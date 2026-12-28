"""Exercise the scripted caller with host transcripts only. No CLI or server."""

import json
import unittest

from loopback import ANSWER, FINISH, PICK, RESULT, lead_step


def receipt(key, text):
    return {"role": "user", "content": [
        {"type": "tool_result", "tool_use_id": "toolu_lead_" + key, "content": text}]}


def question(text=PICK):
    return RESULT + json.dumps({"status": "question", "id": "approach", "question": text,
                                "options": [{"label": "In place"}, {"label": "Alias"}]})


def notice(agent, text=PICK):
    return {"role": "user", "content": (
        f"<task-notification><task-id>{agent}</task-id>{question(text)}</task-notification>")}


class DialogueTest(unittest.TestCase):
    def setUp(self):
        self.messages = [receipt("preflight", "ok"),
                         receipt("agent", question() + "\nagentId: first"),
                         receipt("ask0", f'"{PICK}"="In place"')]

    def step(self, *messages):
        self.messages.extend(messages)
        return lead_step("dialogue", self.messages, [])

    def test_resume_replacement(self):
        self.assertEqual(self.step()[2]["to"], "first")
        launch = self.step(receipt("send0", '{"success":false}'))
        self.assertEqual(launch[:2], ("agent0", "Agent"))
        self.assertIn(PICK, launch[2]["prompt"])
        changed = "Which fallback?"
        self.assertEqual(self.step(receipt("agent0", question(changed) + "\nagentId: second"))[:2],
                         ("ask1", "AskUserQuestion"))
        send = self.step(receipt("ask1", f'"{changed}"="Alias"'))
        self.assertEqual(send[:2], ("send1", "SendMessage"))
        self.assertEqual(send[2]["to"], "second")
        self.assertIn('"answer": "Alias"', send[2]["message"])
        self.assertTrue(self.step(receipt("send1", '{"success":true}')).startswith("Waiting"))

    def test_replay_once_per_question(self):
        replay = self.step(receipt("send0", '{"success":true}'), notice("active"))
        self.assertEqual(replay[:2], ("send1", "SendMessage"))
        self.assertEqual(replay[2]["to"], "active")
        self.assertEqual(replay[2]["message"], ANSWER + json.dumps(
            {"id": "approach", "answer": "In place"}))
        again = self.step(receipt("send1", '{"success":true}'), notice("active"))
        self.assertEqual(again[:2], ("ask2", "AskUserQuestion"))
        self.assertTrue(self.step(receipt("ask2", f'"{PICK}"="Alias"'))[2]["message"].endswith(FINISH))

    def test_reused_id_with_new_question(self):
        changed = "Which fallback?"
        again = self.step(receipt("send0", '{"success":true}'), notice("first", changed))
        self.assertEqual(again[:2], ("ask1", "AskUserQuestion"))
        self.assertEqual(again[2]["questions"][0]["question"], changed)
