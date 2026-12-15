"""The profile's "Score range" card: where a player's next ranked score is likely to land.

A bell curve (a normal distribution) fitted to their last ranked games:

- At most the last `WINDOW` games, and none at all under `MIN_GAMES`.
- A recent game counts for more: a game's weight halves every `HALF_LIFE` games back.
- A game far from the rest, low or high, is set aside before the fit (`unusual`), so one
  game walked away from does not double the curve's width. It is still reported, so the
  chart can draw it in grey.

Plain arithmetic on a list of scores: the query is `stats.recent_scores`.
"""

import math
from statistics import median

WINDOW = 40
MIN_GAMES = 10
HALF_LIFE = 20

# A game is unusual when it is more than this many spreads from the median. The spread
# here is the median distance from the median (which a stray game cannot inflate), scaled
# to a standard deviation, and never taken as under MIN_DISTANCE: a very steady player's
# ordinary good game is not an outlier. So nothing within about 9 points is set aside.
OUTLIER_SPREADS = 3
DISTANCE_TO_DEVIATION = 1.4826
MIN_DISTANCE = 2

# Scores are whole numbers, so a curve narrower than this claims more than they can show
# (and identical scores would give no curve at all).
MIN_SPREAD = 1.0
# How far past the curve's centre the chart's axis reaches, in spreads.
TAIL = 3.5


def unusual(scores: list[int]) -> list[bool]:
    """For each score, whether it is too far from the others to count. At least half of
    them always count: half lie within the median distance by definition."""
    middle = median(scores)
    distance = median(abs(score - middle) for score in scores)
    limit = OUTLIER_SPREADS * DISTANCE_TO_DEVIATION * max(distance, MIN_DISTANCE)
    return [abs(score - middle) > limit for score in scores]


def fit(scores: list[int], weights: list[float]) -> tuple[float, float]:
    """Weighted mean and standard deviation (the unbiased form for weights like these)."""
    total = sum(weights)
    centre = sum(w * s for w, s in zip(weights, scores, strict=True)) / total
    freedom = total - sum(w * w for w in weights) / total
    if freedom <= 0:
        return centre, MIN_SPREAD
    variance = sum(w * (s - centre) ** 2 for w, s in zip(weights, scores, strict=True)) / freedom
    return centre, max(math.sqrt(variance), MIN_SPREAD)


def below(value: float, centre: float, spread: float) -> float:
    """The share of the curve under `value`."""
    return 0.5 * (1 + math.erf((value - centre) / (spread * math.sqrt(2))))


def at_least(score: int, centre: float, spread: float) -> float:
    """The chance of `score` or more. A whole score owns the half point either side of it."""
    return 1 - below(score - 0.5, centre, spread)


def score_range(scores: list[int], record: int | None) -> dict:
    """`scores` are the player's ranked scores, newest first; `record` is their best ever."""
    scores = scores[:WINDOW]
    result = {"window": WINDOW, "needed": MIN_GAMES, "games": len(scores), "record": record}
    if len(scores) < MIN_GAMES:
        return result | {
            "excluded": 0,
            "centre": None,
            "spread": None,
            "low": None,
            "high": None,
            "record_chance": None,
            "scores": [],
        }

    weights = [0.5 ** (age / HALF_LIFE) for age in range(len(scores))]
    aside = unusual(scores)
    counted = [(s, w) for s, w, out in zip(scores, weights, aside, strict=True) if not out]
    centre, spread = fit([s for s, _ in counted], [w for _, w in counted])
    counted_weight = sum(w for _, w in counted)

    first = max(0, min(min(scores), math.floor(centre - TAIL * spread)))
    last = max(max(scores), record or 0, math.ceil(centre + TAIL * spread))
    rows = {
        score: {
            "score": score,
            "games": 0,
            "share": 0.0,
            "excluded": 0,
            "excluded_share": 0.0,
            "exact": round(below(score + 0.5, centre, spread) - below(score - 0.5, centre, spread), 4),
            "at_least": round(at_least(score, centre, spread), 4),
        }
        for score in range(first, last + 1)
    }
    # Every bar is a share of the games that count, the grey ones too, so that all of
    # them are on the curve's scale.
    for score, weight, out in zip(scores, weights, aside, strict=True):
        row = rows[score]
        row["excluded" if out else "games"] += 1
        row["excluded_share" if out else "share"] += weight / counted_weight
    for row in rows.values():
        row["share"] = round(row["share"], 4)
        row["excluded_share"] = round(row["excluded_share"], 4)

    return result | {
        "excluded": sum(aside),
        "centre": round(centre, 2),
        "spread": round(spread, 2),
        # About two games in three land within one spread of the centre.
        "low": max(0, round(centre - spread)),
        "high": round(centre + spread),
        "record_chance": None if record is None else round(at_least(record + 1, centre, spread), 4),
        "scores": list(rows.values()),
    }
