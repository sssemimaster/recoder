"""MusicXML(.mxl/.musicxml/.xml) 단선율 악보를 재생용 음표 목록으로 바꾼다."""
import xml.etree.ElementTree as ET
import zipfile

STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
UNITS = {"whole": 4, "half": 2, "quarter": 1, "eighth": 0.5, "16th": 0.25}
DEFAULT_TEMPO = 90


def load_root(path):
    if str(path).lower().endswith(".mxl"):
        with zipfile.ZipFile(path) as z:
            container = ET.fromstring(z.read("META-INF/container.xml"))
            name = container.find(".//{*}rootfile").get("full-path")
            return ET.fromstring(z.read(name))
    return ET.parse(path).getroot()


def find_tempo(measure):
    for sound in measure.iter("sound"):
        if sound.get("tempo"):
            return float(sound.get("tempo"))
    for metro in measure.iter("metronome"):
        unit = UNITS.get(metro.findtext("beat-unit", ""))
        try:
            per_minute = float(metro.findtext("per-minute", ""))
        except ValueError:
            continue
        if unit:
            dot = 1.5 if metro.find("beat-unit-dot") is not None else 1
            return per_minute * unit * dot
    return None


def play_order(measures):
    """도돌이표와 1번/2번 괄호를 펼쳐 실제 연주 순서(마디 번호 목록)를 만든다."""
    endings, current = {}, None
    for i, m in enumerate(measures):
        for e in m.findall("barline/ending"):
            if e.get("type") == "start":
                current = {int(n) for n in e.get("number", "1").replace(" ", "").split(",") if n.isdigit()}
        if current:
            endings[i] = current
        for e in m.findall("barline/ending"):
            if e.get("type") in ("stop", "discontinue"):
                current = None

    order, i, start, passes, done = [], 0, 0, 1, set()
    while i < len(measures):
        m = measures[i]
        repeats = {r.get("direction"): r for r in m.findall("barline/repeat")}
        if "forward" in repeats and i != start:
            start, passes = i, 1
        if i in endings and passes not in endings[i]:
            i += 1
            continue
        order.append(i)
        back = repeats.get("backward")
        if back is not None and i not in done:
            if passes < int(back.get("times", 2)):
                passes += 1
                i = start
                continue
            done.add(i)
            if i not in endings:
                start, passes = i + 1, 1
        i += 1
    return order


def read_measure(measure, divisions):
    """한 마디를 읽는다. 화음이나 여러 성부는 가장 높은 음 하나만 남긴다."""
    events, cursor, last_start = {}, 0.0, 0.0
    for el in measure:
        if el.tag == "attributes" and el.findtext("divisions"):
            divisions = float(el.findtext("divisions"))
        elif el.tag == "backup":
            cursor -= float(el.findtext("duration", "0")) / divisions
        elif el.tag == "forward":
            cursor += float(el.findtext("duration", "0")) / divisions
        elif el.tag == "note":
            if el.find("grace") is not None or el.find("cue") is not None:
                continue
            length = float(el.findtext("duration", "0")) / divisions
            is_chord = el.find("chord") is not None
            start = last_start if is_chord else cursor
            if not is_chord:
                last_start, cursor = cursor, cursor + length
            midi = None
            pitch = el.find("pitch")
            if pitch is not None:
                midi = (12 * (int(pitch.findtext("octave")) + 1) + STEPS[pitch.findtext("step")]
                        + int(float(pitch.findtext("alter", "0"))))
            ties = {t.get("type") for t in el.findall("tie")}
            key = round(start, 4)
            old = events.get(key)
            if old is None or (midi or -1) > (old["midi"] or -1):
                events[key] = {"midi": midi, "beats": length, "tied": "stop" in ties}
    return [events[k] for k in sorted(events)], divisions


def convert(paths):
    """파일 여러 개(악장)를 이어 붙여 {tempo, notes}를 돌려준다."""
    notes, tempo = [], None
    for path in paths:
        part = load_root(path).find("part")
        if part is None:
            continue
        measures = part.findall("measure")
        parsed, divisions = [], 1.0
        for m in measures:
            events, divisions = read_measure(m, divisions)
            parsed.append(events)
            tempo = tempo or find_tempo(m)
        for i in play_order(measures):
            for ev in parsed[i]:
                prev = notes[-1] if notes else None
                if ev["tied"] and prev and prev["midi"] == ev["midi"]:
                    prev["beats"] += ev["beats"]
                else:
                    notes.append({"midi": ev["midi"], "beats": ev["beats"], "measure": i + 1})
    if not any(n["midi"] is not None for n in notes):
        raise ValueError("음표를 찾지 못했습니다.")
    return {"tempo": round(tempo or DEFAULT_TEMPO), "notes": notes}
