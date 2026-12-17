import json
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import Mock

from Pets.Broti.recordatorios_vitta import (DailySummary, ScheduledMeal, least_shown, load_daily_summary,
                                            load_recommendations, load_tips)


class PetRemindersTest(unittest.TestCase):
    def setUp(self):
        self.state_file = Mock(spec=Path)
        self.now = datetime(2026, 12, 15, 13, 20)

    def save(self, state):
        self.state_file.read_text.return_value = json.dumps({"revision": 1, "state": state})

    def test_summary_uses_adjusted_goal_todays_foods_and_custom_schedule(self):
        self.save({
            "selectedDate": "2026-12-14",
            "profile": {"adjustedTarget": {"goal": "deficit", "kcal": 2100}},
            "logsByDate": {
                "2026-12-14": {"meals": {"cena": [{"kcal": 999}]}},
                "2026-12-15": {"meals": {"desayuno": [{"kcal": 400.4}], "once": [{"kcal": 200.4}]},
                               "skippedMeals": {"almuerzo": True}},
            },
            "weeklyPlan": {"mealTimes": {"1": {"cena": "1930", "snacks": "15:00"}}},
        })
        expected = DailySummary(2100, 1499, ScheduledMeal("Cena", self.now.replace(hour=19, minute=30)))
        self.assertEqual(load_daily_summary(self.state_file, self.now), expected)

    def test_defaults_and_exact_meal_minute(self):
        self.save({"weeklyPlan": {"mealTimes": {"1": {"almuerzo": "25:00"}}}})
        lunch = self.now.replace(minute=30, second=45)
        summary = load_daily_summary(self.state_file, lunch)
        self.assertEqual(summary, DailySummary(1774, 1774, ScheduledMeal("Almuerzo", lunch.replace(second=0))))

    def test_closed_day_retains_calorie_excess_without_an_upcoming_meal(self):
        self.save({"logsByDate": {"2026-12-15": {"closed": True, "meals": {"desayuno": [{"kcal": 1800}]}}}})
        self.assertEqual(load_daily_summary(self.state_file, self.now), DailySummary(1774, -26, None))

    def test_missing_or_invalid_state_is_unavailable(self):
        self.state_file.read_text.side_effect = FileNotFoundError
        self.assertIsNone(load_daily_summary(self.state_file, self.now))
        self.state_file.read_text.side_effect = None
        self.state_file.read_text.return_value = "{"
        self.assertIsNone(load_daily_summary(self.state_file, self.now))

    def advice(self, log, now=None, **state):
        self.save({"logsByDate": {"2026-12-15": log}, **state})
        return {message.key: message.text for message in load_recommendations(self.state_file, now or self.now)}

    def test_recommendations_use_todays_numbers(self):
        advice = self.advice({"meals": {"desayuno": [{"kcal": 390, "p": 22.9}]}, "waterMl": 500, "habits": {"veggies": True}},
                             habitsCatalog=[{"id": "veggies", "text": "Verduras"}, {"id": "hab_1", "text": "Leer"}])
        self.assertEqual(advice["protein"], "Llevas 23 g de 155 g. Para tu almuerzo puedes elegir pollo, pescado o huevos.")
        self.assertEqual(advice["calories"], "Te quedan 1.384 kcal para el almuerzo, los snacks y la cena.")
        self.assertEqual(advice["water"], "Llevas 500 de 2.000 ml. Con un vaso te pones al día.")
        self.assertEqual(advice["habit_hab_1"], "Aún no marcas: Leer")
        self.assertNotIn("habit_veggies", advice)

    def test_a_main_meal_missing_from_the_diary_is_asked_before_giving_numbers(self):
        evening = self.now.replace(hour=20, minute=30)
        advice = self.advice({"meals": {"desayuno": [{"kcal": 390, "p": 23}]}}, evening)
        self.assertEqual({"log_almuerzo", "log_snacks", "water"}, set(advice))
        skipped = self.advice({"meals": {"desayuno": [{"kcal": 390, "p": 23}]}, "skippedMeals": {"almuerzo": True}}, evening)
        self.assertEqual(skipped["calories"], "Te quedan 1.384 kcal para la cena.")

    def test_going_over_the_goal_never_suggests_skipping_meals(self):
        advice = self.advice({"meals": {"desayuno": [{"kcal": 2000}]}})
        self.assertIn("Vas 226 kcal sobre la meta. No te saltes comidas", advice["calories"])

    def test_excluded_foods_are_never_suggested(self):
        profile = {"excludedFoods": ["Pechuga de pollo", "Salmón fresco", "Yogur griego natural"]}
        log = {"meals": {"desayuno": [{"kcal": 390, "p": 23}]}}
        self.assertIn("huevos, legumbres o carne magra", self.advice(log, profile=profile)["protein"])
        afternoon = self.now.replace(hour=16)
        self.assertFalse([tip for tip in load_tips(self.state_file, afternoon) if "yogur" in tip.text.lower()])

    def test_without_a_diary_there_are_tips_but_no_recommendations(self):
        self.state_file.read_text.side_effect = FileNotFoundError
        self.assertEqual(load_recommendations(self.state_file, self.now), [])
        self.assertTrue(load_tips(self.state_file, self.now))

    def test_messages_do_not_repeat_until_all_were_shown(self):
        tips, shown = load_tips(self.state_file, self.now), {}
        first = [least_shown(tips, shown).key for _ in tips]
        self.assertEqual(len(set(first)), len(tips))
        self.assertEqual(least_shown(tips, shown).key, first[0])
