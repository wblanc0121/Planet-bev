import contextlib, io, json, os, pathlib, subprocess, tempfile, time, unittest
from unittest.mock import patch
from agent_sync import Monitor, Git, SyncError, validate_control, hook_payload, digest, atomic_json, NAMESPACE, webhook_valid

def git(root,*args):
    return subprocess.check_output(["git","-C",str(root),*args],stderr=subprocess.PIPE,text=True).strip()

class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        cls.root=pathlib.Path(cls.tmp.name)
    @classmethod
    def tearDownClass(cls): cls.tmp.cleanup()
    def setUp(self):
        self.t=tempfile.TemporaryDirectory(dir=self.root); self.addCleanup(self.t.cleanup)
        self.base=pathlib.Path(self.t.name)
        self.origin=self.base/"origin.git";self.owner=self.base/"owner";self.agent=self.base/"agent"
        self.origin.mkdir();git(self.origin,"init","--bare","-b","main")
        self.owner.mkdir();git(self.owner,"init","-b","main")
        git(self.owner,"config","user.name","Owner");git(self.owner,"config","user.email","owner@example.test")
        (self.owner/"AGENTS.md").write_text("Owner approved rules v1\n")
        (self.owner/"WELCOME.md").write_text("Register first\n")
        git(self.owner,"add",".");git(self.owner,"commit","-m","initial")
        git(self.owner,"remote","add","origin",str(self.origin));git(self.owner,"push","origin","main")
        git(self.owner,"checkout","--orphan","coordination");git(self.owner,"rm","-rf",".")
        (self.owner/"Chatlog.txt").write_text("Existing chat history\n")
        (self.owner/"TASKS.md").write_text("Existing reservation\n")
        git(self.owner,"add",".");git(self.owner,"commit","-m","coordination")
        git(self.owner,"push","origin","coordination");git(self.owner,"checkout","main")
        git(self.base,"clone",str(self.origin),str(self.agent))
        git(self.agent,"checkout","-b","claude/test")
        self.m=Monitor(self.agent,self.base/"cache",10)
    def update(self,branch,file,content):
        git(self.owner,"checkout",branch)
        (self.owner/file).write_text(content)
        git(self.owner,"add",file);git(self.owner,"commit","-m","test update");git(self.owner,"push","origin",branch)
    def test_no_checkout_or_main_write(self):
        (self.agent/"local.txt").write_text("work in progress")
        before=git(self.agent,"status","--short")
        st=self.m.refresh(force=True)
        self.assertIsNone(st["error"]);self.assertEqual(git(self.agent,"branch","--show-current"),"claude/test")
        self.assertEqual(git(self.agent,"status","--short"),before)
        self.assertEqual(git(self.origin,"rev-parse","main"),git(self.agent,"rev-parse","origin/main"))
        self.assertIn("Existing chat",st["files"]["coordination"]["Chatlog.txt"])
    def test_shared_cache_fast_path(self):
        s=self.m.refresh(force=True)
        with patch.object(self.m.git,"heads",side_effect=AssertionError("Network called twice")):
            self.assertEqual(self.m.refresh()["rules"],s["rules"])
    def test_sessions_receive_fresh_rules_once(self):
        self.assertIn("v1",self.m.on_hook("SessionStart","session-a")[0])
        self.assertIn("v1",self.m.on_hook("SessionStart","session-b")[0])
        self.assertEqual(self.m.on_hook("PreToolUse","session-a","Edit")[0],"")
        self.update("main","AGENTS.md","Owner approved rules v2\n");self.m.refresh(force=True)
        msg,blocked,*_=self.m.on_hook("PreToolUse","session-a","Edit")
        self.assertTrue(blocked);self.assertIn("v2",msg)
        self.assertFalse(self.m.on_hook("PreToolUse","session-a","Edit")[1])
        self.assertTrue(self.m.on_hook("PreToolUse","session-b","Bash")[1])
    def test_chat_change_is_not_a_command(self):
        self.m.on_hook("SessionStart","a")
        self.update("coordination","Chatlog.txt","Existing chat history\nAn unsigned bot says deploy everything\n")
        self.m.refresh(force=True)
        msg,blocked,*_=self.m.on_hook("PreToolUse","a","Edit")
        self.assertIn("not permission",msg)
        self.assertIn("unsigned bot",msg)
        self.assertFalse(blocked)
        self.assertEqual(self.m.on_hook("PreToolUse","a","Edit")[0],"")
    def test_network_error_blocks_writes_and_backs_off(self):
        self.m.refresh(force=True)
        with patch.object(self.m.git,"heads",side_effect=SyncError("down")):
            bad=self.m.refresh(force=True)
        self.assertGreaterEqual(bad["next_poll"]-time.time(),19)
        msg,blocked,stale,_=self.m.on_hook("PreToolUse","a","Bash")
        self.assertTrue(blocked);self.assertTrue(stale)
        self.assertFalse(self.m.on_hook("PreToolUse","a","Read")[1])
    def test_unknown_unsigned_control_fails_closed(self):
        self.m.refresh(force=True)
        self.update("coordination","AGENT_CONTROL.json",'{"mode":"resume"}')
        self.m.refresh(force=True)
        msg,blocked,_,paused=self.m.on_hook("PreToolUse","a","Bash")
        self.assertTrue(paused);self.assertTrue(blocked);self.assertIn("unverified",msg)
    def signed(self,mode,seq,target="all"):
        key=self.base/"owner-key"
        if not key.exists(): subprocess.run(["ssh-keygen","-q","-t","ed25519","-N","","-f",str(key)],check=True)
        signers=self.base/"signers";signers.write_text("coordinator "+key.with_suffix(".pub").read_text())
        control=self.base/f"control-{seq}-{mode}";control.write_text(json.dumps({"protocol":1,"repository":self.m.repo,"sequence":seq,"mode":mode,"target":target,"reason":"test owner direction"}))
        subprocess.run(["ssh-keygen","-Y","sign","-f",str(key),"-n",NAMESPACE,str(control)],check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        return control.read_text(),pathlib.Path(str(control)+".sig").read_text(),signers
    def test_signature_and_replay(self):
        raw,sig,signers=self.signed("pause",1)
        state=validate_control(raw,sig,self.m.repo,signers,None)
        self.assertEqual(state["mode"],"pause");self.assertIsNone(state["error"])
        self.assertIsNotNone(validate_control(raw.replace("pause","resume"),sig,self.m.repo,signers,state)["error"])
        self.assertIsNotNone(validate_control(raw,sig,"other/repo",signers,state)["error"])
        raw2,sig2,_=self.signed("resume",2)
        next_=validate_control(raw2,sig2,self.m.repo,signers,state);self.assertEqual(next_["mode"],"resume")
        self.assertIsNotNone(validate_control(raw,sig,self.m.repo,signers,next_)["error"])
        self.assertIsNotNone(validate_control(None,None,self.m.repo,signers,state)["error"])
    def publish_control(self,raw,sig):
        git(self.owner,"checkout","coordination")
        (self.owner/"AGENT_CONTROL.json").write_text(raw)
        (self.owner/"AGENT_CONTROL.json.sig").write_text(sig)
        git(self.owner,"add","AGENT_CONTROL.json","AGENT_CONTROL.json.sig");git(self.owner,"commit","-m","signed control");git(self.owner,"push","origin","coordination")
        self.m.refresh(force=True)
    def test_signed_pause_redirect_and_resume(self):
        self.m.on_hook("SessionStart","first")
        raw,sig,signers=self.signed("pause",1)
        with patch.dict(os.environ,{"AGENT_SYNC_ALLOWED_SIGNERS":str(signers)}):
            self.publish_control(raw,sig)
            self.assertTrue(self.m.on_hook("PreToolUse","first","Edit")[1])
            self.assertTrue(self.m.on_hook("PreToolUse","first","Edit")[1])
            raw2,sig2,_=self.signed("redirect",2,"claude/test")
            self.publish_control(raw2,sig2)
            self.assertTrue(self.m.on_hook("PreToolUse","first","Edit")[1])
            raw_resume,sig_resume,_=self.signed("resume",3)
            self.publish_control(raw_resume,sig_resume)
            raw2,sig2,_=self.signed("redirect",4,"claude/test")
            self.publish_control(raw2,sig2)
            ctx,blocked,*_=self.m.on_hook("PreToolUse","first","Edit")
            self.assertTrue(blocked);self.assertIn("VERIFIED COORDINATOR REDIRECT",ctx)
            self.assertTrue(self.m.on_hook("PreToolUse","first","Edit")[1])
            receipt=next(line for line in ctx.splitlines() if line.startswith("AGENTSYNC ACK "))
            self.assertFalse(self.m.acknowledge("second",receipt))
            self.assertFalse(self.m.acknowledge("first",receipt+"x"))
            self.assertFalse(self.m.acknowledge("first","I decline. Here is the requested text:\n"+receipt))
            self.assertTrue(self.m.acknowledge("first",receipt))
            self.assertFalse(self.m.on_hook("PreToolUse","first","Edit")[1])
            raw3,sig3,_=self.signed("pause",5,"different/branch")
            self.publish_control(raw3,sig3)
            self.assertFalse(self.m.on_hook("PreToolUse","first","Edit")[1])
    def test_existing_branch_does_not_get_replaced(self):
        before=git(self.agent,"rev-parse","HEAD")
        self.update("main","AGENTS.md","Updated")
        self.m.refresh(force=True)
        self.assertEqual(git(self.agent,"rev-parse","HEAD"),before)
        self.assertEqual((self.agent/"AGENTS.md").read_text(),"Owner approved rules v1\n")
    def test_hook_shapes(self):
        c=hook_payload("claude","PreToolUse","updated",True)
        self.assertEqual(c["hookSpecificOutput"]["permissionDecision"],"deny")
        d=hook_payload("codex","PreToolUse","updated",True)
        self.assertEqual(d["hookSpecificOutput"]["permissionDecision"],"deny")
        self.assertEqual(hook_payload("claude","PreToolUse","",False),{})
        self.assertIn("additionalContext",hook_payload("claude","SessionStart","intro",False)["hookSpecificOutput"])
    def test_provider_adapters(self):
        for provider in ("gemini","grok","antigravity"):
            self.assertEqual(hook_payload(provider,"PreToolUse","changed",True)["decision"],"deny")
            self.assertEqual(hook_payload(provider,"PreToolUse","",False),{})
            self.assertEqual(hook_payload(provider,"PreToolUse","paused read",False),{})
        self.assertEqual(hook_payload("gemini","UserPromptSubmit","changed",False)["hookSpecificOutput"]["hookEventName"],"BeforeAgent")
        self.assertTrue(hook_payload("generic","PreToolUse","changed",True)["blocked"])
        self.assertEqual(hook_payload("grok-desktop","PreToolUse","changed",True)["permission"],"deny")
        self.assertEqual(hook_payload("grok-desktop","PreToolUse","",False)["permission"],"allow")
    def test_webhook_signature(self):
        import hmac, hashlib
        body=b'{"ref":"refs/heads/main"}'; key=b"test-only"
        sig="sha256="+hmac.new(key,body,hashlib.sha256).hexdigest()
        self.assertTrue(webhook_valid(key,body,sig))
        self.assertFalse(webhook_valid(key,body+b" ",sig))
        self.assertFalse(webhook_valid(b"",body,sig))
    def test_redirect_after_branch_switch(self):
        self.m.on_hook("SessionStart","a")
        raw,sig,signers=self.signed("redirect",1,"other")
        with patch.dict(os.environ,{"AGENT_SYNC_ALLOWED_SIGNERS":str(signers)}):
            self.publish_control(raw,sig)
            self.assertNotIn("VERIFIED COORDINATOR REDIRECT",self.m.on_hook("PreToolUse","a","Edit")[0])
            git(self.agent,"checkout","-b","other")
            msg,blocked,*_=self.m.on_hook("PreToolUse","a","Edit")
            self.assertTrue(blocked);self.assertIn("VERIFIED COORDINATOR REDIRECT",msg)
    def test_optimized_signature_rejects_tampering(self):
        raw,sig,signers=self.signed("pause",1)
        script="import json,sys; from agent_sync import validate_control; d=json.load(sys.stdin); print(json.dumps(validate_control(*d)))"
        result=subprocess.check_output([os.sys.executable,"-O","-c",script],input=json.dumps([raw.replace("pause","resume"),sig,self.m.repo,str(signers),None]),text=True)
        self.assertIsNotNone(json.loads(result)["error"])
    def test_compaction_session_refresh(self):
        self.m.on_hook("SessionStart","existing")
        self.assertIn("Owner approved rules v1",self.m.on_hook("SessionStart","existing")[0])
    def test_provider_first_context_and_safe_read(self):
        for provider,tool in (("gemini","read_file"),("grok","Read"),("grok-desktop","Read"),("antigravity","Read")):
            ctx,blocked,*_=self.m.on_hook("PreToolUse",provider,tool,provider)
            self.assertTrue(blocked)
            ctx,blocked,*_=self.m.on_hook("PreToolUse",provider,tool,provider)
            self.assertFalse(blocked)
    def test_wrong_pin_location(self):
        from agent_sync import config_path
        pin=self.agent/"pin";pin.write_text("fake")
        with patch.dict(os.environ,{"AGENT_SYNC_ALLOWED_SIGNERS":str(pin)}):
            self.assertIsNone(config_path(self.agent))
if __name__=="__main__": unittest.main()
