"""Daily summary and recommendations from the state saved by VITTA's local server."""

import json
import math
import random
import re
from datetime import datetime, timedelta
from typing import NamedTuple, Optional


# Match the diary defaults in assets/js/data.js and assets/js/state.js.
MEALS = {
    "desayuno": ("Desayuno", "08:00"),
    "almuerzo": ("Almuerzo", "13:30"),
    "cena": ("Cena", "20:00"),
    "snacks": ("Snacks", "17:00"),
}
DEFAULT_PROFILE = {"sex": "male", "age": 38, "weight": 74, "height": 170,
                   "activity": 1.375, "goal": "deficit", "macroSplit": "high_protein"}
PROTEIN_SHARE = {"high_protein": 0.35, "low_carb": 0.30}
WATER_GOAL_ML = 2000
GLASS_ML = 250

MEAL_LOG_DELAY = timedelta(hours=1)  # After this long, the pet asks about a meal that was not logged.
MEAL_QUESTIONS = {
    "desayuno": "¿Qué desayunaste hoy?",
    "almuerzo": "¿Qué almorzaste hoy?",
    "cena": "¿Qué cenaste hoy?",
    "snacks": "¿Comiste algún snack hoy?",
}
MEAL_NAMES = {"desayuno": "el desayuno", "almuerzo": "el almuerzo", "cena": "la cena", "snacks": "los snacks"}
# Each food with the ingredients that rule it out when the profile excludes them.
PROTEIN_FOODS = (
    ("pollo", ("Pechuga de pollo",)),
    ("pescado", ("Merluza / Pescado blanco", "Salmón fresco", "Atún al agua (lata)")),
    ("huevos", ("Huevos",)),
    ("legumbres", ("Lentejas cocidas", "Garbanzos cocidos")),
    ("carne magra", ("Carne vacuno magra",)),
    ("tofu", ("Tofu firme",)),
)
# Protein and water have their own recommendations, with today's numbers.
HABIT_ADVICE = {
    "veggies": "Aún no marcas tus frutas y verduras. Una ensalada o una fruta ya suman.",
    "unprocessed": "Si te da sed o hambre entre comidas, prefiere agua y alimentos poco procesados.",
    "activity": "Aún no marcas tu actividad de hoy. Una caminata corta también cuenta.",
}
# (first hour, hour when it stops, advice, ingredients that rule it out)
TIPS = (
    (9, 21, "Descansa la vista: cada 20 minutos, mira algo lejano por 20 segundos.", ()),
    (9, 21, "Suelta los hombros y apoya bien la espalda en la silla.", ()),
    (9, 21, "¿Llevas mucho rato en la silla? Levántate y camina un par de minutos.", ()),
    (9, 21, "Deja una botella de agua a la vista: así es más fácil acordarte de tomarla.", ()),
    (9, 21, "Respira lento cinco veces: inhala por la nariz y suelta el aire sin apuro.", ()),
    (9, 21, "Estira el cuello y las muñecas unos segundos, sin forzar.", ()),
    (9, 21, "Comer sin pantallas te ayuda a notar cuándo ya comiste suficiente.", ()),
    (9, 21, "La fruta entera tiene más fibra que el jugo y te quita mejor el hambre.", ()),
    (9, 21, "Para comparar dos productos envasados, mira los valores por cada 100 g.", ()),
    (9, 12, "Decide ahora qué vas a almorzar: con hambre cuesta más elegir bien.", ()),
    (9, 12, "Si comes pan, prefiere el integral: aporta más fibra.", ("Pan integral de molde",)),
    (9, 12, "Toma unos minutos de luz natural en la mañana: ayuda a tu ritmo de sueño.", ()),
    (12, 15, "Una guía simple para tu plato: mitad verduras, un cuarto proteína y un cuarto carbohidratos.", ()),
    (12, 15, "Come con calma: la sensación de saciedad tarda un rato en llegar.", ()),
    (13, 16, "Una caminata corta después de almorzar ayuda a controlar el azúcar en la sangre.", ()),
    (13, 16, "Si te sobró comida, refrigérala antes de dos horas.", ()),
    (15, 19, "Para la tarde, una manzana con almendras llena más que unas galletas.", ("Manzana", "Almendras naturales")),
    (15, 19, "Un yogur natural con fruta es un snack simple y con proteína.", ("Yogur griego natural",)),
    (15, 21, "El café a esta hora puede afectar tu sueño. Prueba con agua o una infusión.", ()),
    (15, 21, "Si vas al supermercado, lleva tu lista de VITTA y evita ir con hambre.", ()),
    (18, 21, "Adelanta algo para mañana: dejar la ensalada lavada ya te ahorra tiempo.", ("Ensalada verde mixta",)),
    (18, 21, "Intenta cenar un par de horas antes de acostarte.", ()),
    (18, 21, "Acostarte siempre a una hora parecida te ayuda a dormir mejor.", ()),
    (18, 21, "Antes de terminar el día, marca en VITTA los hábitos que cumpliste.", ()),
)


class ScheduledMeal(NamedTuple):
    label: str
    time: datetime


class MealSlot(NamedTuple):
    key: str
    label: str
    time: datetime
    foods: list
    pending: bool


class Message(NamedTuple):
    key: str
    title: str
    text: str


class DailySummary(NamedTuple):
    target_kcal: int
    remaining_kcal: int
    next_meal: Optional[ScheduledMeal]


def as_object(value):
    return value if isinstance(value, dict) else {}


def calorie_target(profile):
    # Match calculateTargets in assets/js/nutrition.js, including adjusted goals.
    goal = profile["goal"]
    adjusted = as_object(profile.get("adjustedTarget"))
    kcal = adjusted.get("kcal")
    if adjusted.get("goal") == goal and type(kcal) is int and 1200 <= kcal <= 6000:
        return kcal
    sex_factor = 5 if profile["sex"] == "male" else -161
    bmr = 10 * float(profile["weight"]) + 6.25 * float(profile["height"]) - 5 * float(profile["age"]) + sex_factor
    offset = -450 if goal == "deficit" else 300 if goal == "surplus" else 0
    return max(1200, math.floor(bmr * float(profile["activity"]) + offset + 0.5))


def normalized_time(value, default):
    match = re.fullmatch(r"([0-9]{1,2}):?([0-9]{2})", value.strip()) if isinstance(value, str) else None
    if match and int(match[1]) < 24 and int(match[2]) < 60:
        return f"{match[1].zfill(2)}:{match[2]}"
    return default


def today_log(state, now):
    return as_object(as_object(state.get("logsByDate")).get(now.date().isoformat()))


def meal_slots(state, now):
    log = today_log(state, now)
    meals = as_object(log.get("meals"))
    skipped = as_object(log.get("skippedMeals"))
    times = as_object(as_object(state.get("weeklyPlan")).get("mealTimes"))
    times = as_object(times.get(str(now.weekday())))
    slots = []
    for key, (label, default_time) in MEALS.items():
        foods = meals.get(key)
        if key == "snacks" and not isinstance(foods, list):
            foods = meals.get("once")
        foods = foods if isinstance(foods, list) else []
        hour, minute = map(int, normalized_time(times.get(key), default_time).split(":"))
        scheduled = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        pending = not foods and not log.get("closed") and not skipped.get(key)
        slots.append(MealSlot(key, label, scheduled, foods, pending))
    return slots


def consumed(slots, nutrient):
    amounts = (as_object(food).get(nutrient) for slot in slots for food in slot.foods)
    return math.floor(sum(x for x in amounts if type(x) in (int, float) and math.isfinite(x)) + 0.5)


def daily_summary(state, now):
    slots = meal_slots(state, now)
    target = calorie_target(DEFAULT_PROFILE | as_object(state.get("profile")))
    current_minute = now.replace(second=0, microsecond=0)
    upcoming = [ScheduledMeal(slot.label, slot.time) for slot in slots if slot.pending and slot.time >= current_minute]
    return DailySummary(target, target - consumed(slots, "kcal"), min(upcoming, key=lambda meal: meal.time, default=None))


def protein_target(profile):
    # Match the protein share in calculateTargets.
    share = PROTEIN_SHARE.get(profile["macroSplit"], 0.25)
    if profile["macroSplit"] == "custom":
        share = float(as_object(profile.get("customMacros")).get("p") or 25) / 100
    return math.floor(calorie_target(profile) * share / 4 + 0.5)


def expected_water(hour):
    # Match expectedWaterBy in assets/js/reminders.js.
    share = min(1, max(0, (hour - 8) / 13))
    return math.floor(WATER_GOAL_ML * share / GLASS_ML) * GLASS_ML


def grouped(number):
    return f"{number:,}".replace(",", ".")


def listed(words, conjunction):
    return f" {conjunction} ".join(filter(None, (", ".join(words[:-1]), words[-1])))


def excluded_foods(state):
    foods = as_object(state.get("profile")).get("excludedFoods")
    return {food for food in foods if isinstance(food, str)} if isinstance(foods, list) else set()


def recommendations(state, now):
    """Advice based on today's diary. Only what applies at this hour."""
    profile = DEFAULT_PROFILE | as_object(state.get("profile"))
    log = today_log(state, now)
    slots = meal_slots(state, now)
    messages = []
    waiting = [slot for slot in slots if slot.pending and slot.time + MEAL_LOG_DELAY >= now]
    missed = [slot for slot in slots if slot.pending and slot.time + MEAL_LOG_DELAY < now]

    for slot in missed:
        messages.append(Message(f"log_{slot.key}", MEAL_QUESTIONS[slot.key],
                                "Anótalo en VITTA para que los números de tu día sean correctos."))
    # Without a main meal in the diary, what is left for the day would look larger than it is.
    complete = all(slot.key == "snacks" for slot in missed)

    goal, eaten = protein_target(profile), consumed(slots, "p")
    main_meals = sorted((slot for slot in waiting if slot.key in {"almuerzo", "cena"}), key=lambda slot: slot.time)
    if complete and goal - eaten >= 20 and main_meals:
        excluded = excluded_foods(state)
        foods = [food for food, ingredients in PROTEIN_FOODS if not excluded.intersection(ingredients)][:3]
        advice = f"Para tu {main_meals[0].label.lower()} puedes elegir {listed(foods, 'o')}." if foods else \
            f"Aprovecha tu {main_meals[0].label.lower()} para sumar."
        messages.append(Message("protein", "Proteína de hoy", f"Llevas {eaten} g de {goal} g. {advice}"))
    elif eaten >= goal:
        messages.append(Message("protein", "Proteína de hoy", f"¡Llegaste a tu meta! Llevas {eaten} g de {goal} g."))

    left = calorie_target(profile) - consumed(slots, "kcal")
    if left < 0:
        messages.append(Message("calories", "Tu día", f"Vas {grouped(-left)} kcal sobre la meta. No te saltes comidas "
                                                      "para compensar: retoma tu plan en la siguiente."))
    elif complete and waiting:
        meals = listed([MEAL_NAMES[slot.key] for slot in sorted(waiting, key=lambda slot: slot.time)], "y")
        messages.append(Message("calories", "Tu día", f"Te quedan {grouped(left)} kcal para {meals}."))

    water = log.get("waterMl")
    water = int(water) if type(water) in (int, float) and math.isfinite(water) else 0
    expected = expected_water(now.hour)
    progress = f"Llevas {grouped(water)} de {grouped(WATER_GOAL_ML)} ml"
    if water >= WATER_GOAL_ML:
        messages.append(Message("water", "Agua de hoy", f"¡Meta cumplida! {progress}."))
    elif water < expected:
        advice = "Con un vaso te pones al día." if expected - water <= GLASS_ML else "Toma un vaso ahora y sigue de a poco."
        messages.append(Message("water", "Agua de hoy", f"{progress}. {advice}"))
    elif water:
        messages.append(Message("water", "Agua de hoy", f"{progress}. Vas a buen ritmo."))

    done = as_object(log.get("habits"))
    catalog = state.get("habitsCatalog")
    habits = [habit for habit in catalog if isinstance(habit, dict)] if isinstance(catalog, list) else []
    for habit in habits:
        key, name = habit.get("id"), habit.get("text")
        if not isinstance(key, str) or not isinstance(name, str) or done.get(key) or key in {"protein", "water"}:
            continue
        messages.append(Message(f"habit_{key}", "Hábito de hoy", HABIT_ADVICE.get(key, f"Aún no marcas: {name[:100]}")))
    if habits and all(done.get(habit.get("id")) for habit in habits):
        messages.append(Message("habits_done", "Hábitos de hoy", "¡Los completaste todos! Buen trabajo."))
    return messages


def tips(state, now):
    excluded = excluded_foods(state)
    return [Message(text, "Consejo", text) for start, end, text, ingredients in TIPS
            if start <= now.hour < end and not excluded.intersection(ingredients)]


def least_shown(messages, shown):
    """The message shown longest ago, at random among those not shown yet. Remembers the choice in shown."""
    if not messages:
        return None
    message = min(messages, key=lambda item: (shown.get(item.key, 0), random.random()))
    shown[message.key] = max(shown.values(), default=0) + 1
    return message


def read_state(state_file, build, now):
    try:
        data = as_object(json.loads(state_file.read_text(encoding="utf-8")))
        state = data.get("state")
        if isinstance(state, dict):
            return build(state, now)
    except (OSError, ValueError, TypeError, OverflowError, RecursionError):
        pass
    return None


def load_daily_summary(state_file, now):
    return read_state(state_file, daily_summary, now)


def load_recommendations(state_file, now):
    return read_state(state_file, recommendations, now) or []


def load_tips(state_file, now):
    # The general tips do not need the diary: only the excluded foods.
    return read_state(state_file, tips, now) or tips({}, now)
