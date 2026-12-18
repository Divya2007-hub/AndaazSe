"""Regression for speech that spans multiple steps and packaged ingredients."""

from fastapi.testclient import TestClient

from backend.app.api.main import create_workspace
from backend.tests.test_batch import session


def test_noodles(tmp_path):
    with TestClient(create_workspace(tmp_path / "noodles.db")) as client:
        sid, state = session(
            client,
            [
                "आज मुझे मग्गी बनानी है तो पहले पानी बॉयल करने है। उसमें मैगी थोड़ी डाल ली है। एक पैकेट मग्गी डाल ली है।",
                "तो एक पैकेट में",
                "हंड्रेड ग्रामस मैगी होते हैं तो उसने डाल लिया है उसके बाद जब थोड़ी बॉयल हो जाए मैगी तो मैगी निकाल लिया है फिर उसको सूखी होने की थोड़ी सी ड्राई होने के लिए रख देनी है ठंडी पानी से धो के फिर",
                "एक पेन लेनी है जिसमें ओआईएल गर्म करनी है टू स्पून ऑइल गर्म गर्म करने है फिर थोड़ी चॉप्ड ओनियंस और वेजिटेबल्स लाइक",
                "कैरेट डालनी है और फिर",
                "हाँ",
                "मग्गी मसाला डालनी है। फिर वो जो बॉयल्ड मैगी है उसमें डाल देनी है।",
                "और फिर रेडी है हमारा।",
            ],
        )
        batch = state["estimation"]["batch"]
        assert len(batch["items"]) == 6
        items = {
            x["ingredient"]: (x["quantity"], x["unit"], x["estimated"])
            for x in batch["items"]
        }
        assert items["maggi noodles"] == ("100", "g", False)
        assert items["oil"] == ("2", "spoon", False)
        assert items["water"] == ("600", "ml", True)
        assert items["carrots"] == ("0.75", "piece", True)
        assert items["onions"] == ("4", "tbsp", True)
        assert items["maggi masala"] == ("1", "sachet", True)
        assert not set(p["id"] for p in state["context"]["pending"]) - set(
            batch["covered"]
        )
        result = (
            client.put(
                "/recipes/" + sid,
                json={"title": "Noodles", "version": len(state["history"])},
            )
            .raise_for_status()
            .json()
        )
        assert result["estimation"]["batch"] == batch


def test_closest_ingredient(tmp_path):
    with TestClient(create_workspace(tmp_path / "ingredients.db")) as c:
        _, s = session(
            c,
            [
                "Boil water for 100 grams of Maggi",
                "Oil two spoons",
                "Add carrots",
                "Add onions",
            ],
        )
        items = {x["ingredient"]: x for x in s["estimation"]["batch"]["items"]}
        assert items["oil"]["quantity"] == "2"
        assert items["maggi noodles"]["quantity"] == "100"
        assert items["carrots"]["estimated"]
        assert items["water"]["estimated"] and items["water"]["quantity"] == "300"
