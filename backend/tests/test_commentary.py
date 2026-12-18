"""Speech replay from anonymised cooking-only ASR fragments, plus unit variants."""

import pytest
from fastapi.testclient import TestClient

from backend.app.api.main import create_workspace
from backend.tests.test_batch import session


@pytest.fixture(scope="module")
def session_api(tmp_path_factory):
    with TestClient(
        create_workspace(tmp_path_factory.mktemp("commentary") / "speech.db")
    ) as client:
        yield client


@pytest.mark.parametrize(
    "lines,expected",
    [
        (
            [
                "आज हम गाजर का हलवा बनाएंगे।",
                "उसमें एक केजी गाजर डालेंगे। फिर धीमी आँच में पकने देंगे।",
                "और",
                "थोड़ा लाइक फाइव",
                "थ्री हंड्रेड मूल दूध डालेंगे।",
                "फिर इसको धीमी आँच में पकने देंगे।",
                "फिर त्वो हंड्रेड ग्राम सुगर डालेंगे।",
                "और फिर थोड़ी लाल होने तक पकने देंगे।",
                "और फिर घी डालेंगे।",
                "फिर जब तक गाजर मुलायम ना हो जाए तब तक गाजर पकने देंगे।",
                "और फिर तैयार है हमारा गाजर का हलवा",
            ],
            {
                "carrots": ("1000", "g", False),
                "sugar": ("200", "g", False),
                "milk": ("300", "ml", True),
                "ghee": ("51", "g", True),
            },
        ),
        (
            [
                "आज हम गाजर का हलवा बनाएंगे सबसे पहले 1 kg गाजर ले लो इसमें थोड़ा सा घी डाल दो अब थोड़ी सी चीनी डालना",
                "हाँ गाँव से नरम हो जाए तब दूध डालना",
                "अब 200g गाजर और डाल दो। धीमी आंच पर पकने दो जब दूध सूख जाए तब हलवा तैयार है।",
            ],
            {
                "carrots": ("1200", "g", False),
                "sugar": ("210", "g", True),
                "milk": ("1050", "ml", True),
                "ghee": ("61", "g", True),
            },
        ),
        (
            [
                "आज हम गाजर का हलवा बनाएंगे।",
                "इसमें एक खेती गाजर डालेंगे।",
                "धीमी आंच में पकने देंगे जब तक गाजर नरम नहीं हो जाती।",
                "थोड़ी सी घी डालेंगे।",
                "थोड़ी सी चीनी और डालेंगे।",
                "लाइक फिफ्टी ग्राम",
            ],
            {
                "carrots": ("1000", "g", True),
                "sugar": ("50", "g", True),
                "ghee": ("51", "g", True),
            },
        ),
        (
            [
                "आज हम गाजर का हलवा बनाएंगे।",
                "मैंने 1 kg गाजर ली है।",
                "थोड़ी सी चीनी डाल देना घासर नरम हो जाए तब तक दूध डालना धीमी आंच पर पकाना।",
            ],
            {
                "carrots": ("1000", "g", False),
                "sugar": ("175", "g", True),
                "milk": ("875", "ml", True),
            },
        ),
    ],
)
def test_real_speech(session_api, lines, expected):
    sid, state = session(session_api, lines)
    projection = state["estimation"]
    assert projection["dish"] == "Gajar Ka Halwa"
    assert any("धीमी" in x["text"] for x in state["reconciliation"]["method"])
    assert not {p["id"] for p in state["context"]["pending"]} - set(
        projection["batch"]["covered"]
    )
    saved = (
        session_api.put(
            "/recipes/" + sid,
            json={"title": projection["dish"], "version": len(state["history"])},
        )
        .raise_for_status()
        .json()
    )
    assert {
        x["ingredient"]: (x["quantity"], x["unit"], x["estimated"])
        for x in saved["estimation"]["batch"]["items"]
    } == expected


@pytest.mark.parametrize(
    "lines,name,quantity,unit",
    [
        (["one kg carrots 200 grams sugar 200 ml milk"], "milk", "200", "ml"),
        (["one kg carrots 200 grams sugar 200 ml milk"], "sugar", "200", "g"),
        (["one kg carrots"], "carrots", "1000", "g"),
        (["one kilo carrots"], "carrots", "1000", "g"),
        (["दो सौ ग्राम चीनी डालेंगे"], "sugar", "200", "g"),
        (["२०० एम एल दूध"], "milk", "200", "ml"),
        (["200 ml milk"], "milk", "200", "ml"),
        (["200 grams of sugar"], "sugar", "200", "g"),
        (["do katori chawal"], "rice", "2", "bowl"),
        (["two spoons of ghee"], "ghee", "2", "spoon"),
        (["एक लीटर दूध लेंगे"], "milk", "1000", "ml"),
        (["Add one", "kilo", "carrots"], "carrots", "1000", "g"),
        (["चीनी डालेंगे", "टू हंड्रेड", "ग्राम"], "sugar", "200", "g"),
        (["one", "litre milk"], "milk", "1000", "ml"),
        (["One kilo poha", "two spoons of oil"], "poha", "1000", "g"),
    ],
)
def test_units(session_api, lines, name, quantity, unit):
    _, s = session(session_api, lines)
    rows = s["estimation"]["batch"]["items"]
    assert [(r["quantity"], r["unit"]) for r in rows if r["ingredient"] == name] == [
        (quantity, unit)
    ], rows


def test_streaming_spelling_repairs_are_only_suggestions(session_api):
    _, state = session(session_api, ["आई किलो गाजर डालो।", "दो च मार्क चीनी डालो।"])
    items = state["estimation"]["batch"]["items"]
    assert [(x["quantity"], x["unit"], x["estimated"]) for x in items] == [
        ("1000", "g", True),
        ("2", "spoon", True),
    ]
    assert not state["ingredients"]
