"""Exercise the scripted caller with host transcripts only. No CLI or server."""

import json
import unittest

from loopback import ANSWER, BEGIN, END, FINISH, FIRST, PICK, RESULT, SAVE, lead_step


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

    def test_question_after_finish_stops_without_asking(self):
        changed = "Which fallback?"
        send = self.step(receipt("send0", '{"success":true}'), notice("first", changed),
                         receipt("ask1", f'"{changed}"="Alias"'))
        self.assertTrue(send[2]["message"].endswith(FINISH))
        self.messages.append(receipt("send1", '{"success":true}'))
        for text in (PICK, "Which owner?"):  # A replayable question and a new one.
            end = lead_step("dialogue", [*self.messages, notice("first", text)], [])
            self.assertIn("after the limit. Nothing is saved.", end)

    def test_every_taken_path_needs_its_own_save(self):
        shell = ["preflight", "resolve <slug>", "folder", "create <folder> <path>"]
        draft = RESULT + json.dumps({"status": "draft"}) + f"\n{BEGIN}\n{FIRST}{END}\nagentId: a"
        messages = [receipt("preflight", "ok"), receipt("agent", draft)]
        for turn in range(3):
            tag = f"0_{turn}"
            self.assertEqual(lead_step("dialogue", messages, shell)[0], f"path{tag}")
            messages.append(receipt(f"path{tag}", f"docs/{turn}.md"))
            self.assertEqual(lead_step("dialogue", messages, shell)[0], f"save{tag}")
            messages += [receipt(f"save{tag}", f'"{SAVE}"="Save"'), receipt(f"folder{tag}", "/p"),
                         receipt(f"write{tag}", "ok"),
                         receipt(f"create{tag}", "saved" if turn == 2 else "taken")]
        self.assertEqual(lead_step("dialogue", messages, shell), "Brainstorm saved to: docs/2.md")
        messages[-1] = receipt("create0_2", "taken")
        exhausted = receipt("path0_3", "too many collisions")
        exhausted["content"][0]["is_error"] = True
        self.assertIn("Nothing is saved", lead_step("dialogue", [*messages, exhausted], shell))
