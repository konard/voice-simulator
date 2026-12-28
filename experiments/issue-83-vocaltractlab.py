"""Render a sustained vowel with the tester's VocalTractLab API. Unlicense."""

import sys
from ctypes import CDLL, byref, c_int
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree.ElementTree import Element, ElementTree, SubElement


def render(library, speaker, vowel, output):
    if vowel not in ("a", "i", "u"):
        raise ValueError("Expected an a, i or u speaker shape")
    score = Element("gestural_score")
    for kind, unit, value in (
        ("vowel", "", vowel),
        ("glottal-shape", "", "modal"),
        ("f0", "st", "81.3763"),  # 110 Hz in VTL's semitones above 1 Hz
        ("lung-pressure", "dPa", "8000"),
    ):
        sequence = SubElement(
            score, "gesture_sequence", type=f"{kind}-gestures", unit=unit
        )
        SubElement(
            sequence,
            "gesture",
            value=value,
            slope="0",
            duration_s="1.2",
            time_constant_s="0.012",
            neutral="0",
        )
    api = CDLL(str(Path(library).resolve()))
    if api.vtlInitialize(speaker.encode()) != 0:
        raise RuntimeError("Could not initialize the VocalTractLab speaker")
    try:
        with TemporaryDirectory() as temporary:
            gesture = Path(temporary) / "vowel.ges"
            ElementTree(score).write(gesture)
            count = c_int()
            if (
                api.vtlGesturalScoreToAudio(
                    str(gesture).encode(),
                    output.encode(),
                    None,
                    byref(count),
                    0,
                )
                != 0
            ):
                raise RuntimeError(
                    "VocalTractLab did not render the gestural score"
                )
    finally:
        api.vtlClose()


if __name__ == "__main__":
    render(*sys.argv[1:])
