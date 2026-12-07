import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from musicxml_to_json import convert  # noqa: E402


def note(step, octave=5, dur=1, alter=0, extra=""):
    return (f"<note><pitch><step>{step}</step><alter>{alter}</alter><octave>{octave}</octave></pitch>"
            f"<duration>{dur}</duration>{extra}</note>")


def run(*measures):
    body = "".join(f"<measure>{m}</measure>" for m in measures)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "a.musicxml"
        path.write_text(f'<score-partwise><part id="P1">{body}</part></score-partwise>')
        return convert([path])


def midis(result):
    return [n["midi"] for n in result["notes"]]


FWD = '<barline><repeat direction="forward"/></barline>'
BACK = '<barline><repeat direction="backward"/></barline>'


class ConvertTest(unittest.TestCase):
    def test_pitch_accidental_rest_tempo(self):
        r = run('<direction><sound tempo="100"/></direction>' + note("C") + note("F", alter=1)
                + "<note><rest/><duration>1</duration></note>")
        self.assertEqual(midis(r), [72, 78, None])
        self.assertEqual(r["tempo"], 100)

    def test_tie_is_merged(self):
        r = run(note("C", extra='<tie type="start"/>'), note("C", extra='<tie type="stop"/>'))
        self.assertEqual([n["beats"] for n in r["notes"]], [2])

    def test_repeat(self):
        r = run(note("C"), FWD + note("D") + BACK, note("E"))
        self.assertEqual(midis(r), [72, 74, 74, 76])

    def test_first_and_second_ending(self):
        one = '<barline><ending number="1" type="start"/></barline>'
        one_end = '<barline><ending number="1" type="stop"/><repeat direction="backward"/></barline>'
        two = '<barline><ending number="2" type="start"/></barline>'
        two_end = '<barline><ending number="2" type="discontinue"/></barline>'
        r = run(note("C"), one + note("D") + one_end, two + note("E") + two_end, note("F"))
        self.assertEqual(midis(r), [72, 74, 72, 76, 77])

    def test_two_repeated_sections(self):
        r = run(note("C") + BACK, FWD + note("D") + BACK)
        self.assertEqual(midis(r), [72, 72, 74, 74])

    def test_chord_keeps_highest(self):
        r = run(note("C") + note("G", extra="<chord/>"))
        self.assertEqual(midis(r), [79])

    def test_no_notes_is_error(self):
        with self.assertRaises(ValueError):
            run("")


if __name__ == "__main__":
    unittest.main()
