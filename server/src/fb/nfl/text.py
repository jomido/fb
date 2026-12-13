"""Play-by-play text, written from structured fields in our own voice. Pure.

nflverse's own descriptions carry real names, so they are never imported;
everything here is built from a Play, the fictional names of its
participants (role -> name), and the fictional team names (franchise -> name).
"""

from collections.abc import Mapping

from fb.nfl.models import Play

ORDINAL = {1: "first", 2: "second", 3: "third", 4: "fourth"}

RUN_PHRASES = {
    ("left", "end"): "around left end",
    ("right", "end"): "around right end",
    ("left", "tackle"): "off left tackle",
    ("right", "tackle"): "off right tackle",
    ("left", "guard"): "behind left guard",
    ("right", "guard"): "behind right guard",
}


def yards(n: int | None) -> str:
    if not n:
        return "no gain"
    if n < 0:
        return f"a loss of {-n}" + (" yard" if n == -1 else " yards")
    return f"{n} yard" + ("" if n == 1 else "s")


def run_phrase(location: str | None, gap: str | None) -> str:
    if location == "middle":
        return "up the middle"
    if location and gap and (location, gap) in RUN_PHRASES:
        return RUN_PHRASES[(location, gap)]
    return f"to the {location}" if location else ""


def pass_phrase(length: str | None, location: str | None) -> str:
    sides = {"middle": "over the middle", "left": "to the left", "right": "to the right"}
    return " ".join(p for p in (length, sides.get(location or "")) if p)


def describe(play: Play, who: Mapping[str, str], teams: Mapping[str, str]) -> str:
    """One play as a sentence or two. `who`: role -> fictional name; `teams`: franchise -> name."""

    def name(*roles: str) -> str:
        for role in roles:
            if role in who:
                return who[role]
        return (
            "the ball carrier"
            if "rusher" in roles
            else "the quarterback"
            if "passer" in roles
            else "a player"
        )

    offense = teams.get(play.posteam or "", "offense")
    defense = teams.get(play.defteam or "", "defense")
    kind = play.play_type_nfl or ""

    if kind == "GAME_START":
        return "We're under way."
    if kind == "END_QUARTER":
        if play.qtr == 2:
            return "That's the end of the first half."
        if play.qtr and play.qtr in ORDINAL:
            return f"End of the {ORDINAL[play.qtr]} quarter."
        return "End of the period."
    if kind == "END_GAME":
        return "That's the game."
    if kind == "TIMEOUT" or (play.timeout and play.play_type == "no_play" and not play.penalty):
        team = teams.get(play.timeout_team or "")
        return f"Timeout, {team}." if team else "Timeout."

    main = ""
    pt = play.play_type
    if pt == "kickoff":
        dist = f" {play.kick_distance} yards" if play.kick_distance else ""
        main = f"{name('kicker')} kicks off{dist}."
        if play.touchback:
            main += " Touchback."
        elif "kickoff_returner" in who:
            main += f" {who['kickoff_returner']} brings it back {yards(play.return_yards)}."
    elif pt == "punt":
        dist = f" {play.kick_distance} yards" if play.kick_distance else ""
        main = f"{name('punter')} punts{dist}."
        if play.touchback:
            main += " Touchback."
        elif "punt_returner" in who:
            main += f" {who['punt_returner']} returns it {yards(play.return_yards)}."
    elif pt == "field_goal":
        result = {"made": "is good", "missed": "is no good", "blocked": "is blocked"}
        dist = f"{play.kick_distance}-yard " if play.kick_distance else ""
        outcome = result.get(play.field_goal_result or "", "is up")
        main = f"{name('kicker')}'s {dist}field goal attempt {outcome}."
    elif pt == "extra_point":
        result = {"good": "is good", "failed": "is no good", "blocked": "is blocked"}
        main = (
            f"{name('kicker')}'s extra point {result.get(play.extra_point_result or '', 'is up')}."
        )
    elif play.two_point_conv_result:
        outcome = "is good" if play.two_point_conv_result == "success" else "fails"
        how = (
            f"{name('passer')} to {name('receiver')}" if pt == "pass" and "receiver" in who
            else name("rusher", "passer")
        )  # fmt: skip
        return f"Two-point try: {how}, and it {outcome}."
    elif pt == "qb_spike" or play.qb_spike:
        main = f"{name('passer')} spikes it to stop the clock."
    elif pt == "qb_kneel" or play.qb_kneel:
        main = f"{name('rusher', 'passer')} takes a knee."
    elif pt == "run":
        if play.qb_scramble:
            main = f"{name('rusher')} scrambles for {yards(play.yards_gained)}."
        else:
            where = run_phrase(play.run_location, play.run_gap)
            main = f"{name('rusher')} runs {where} for {yards(play.yards_gained)}.".replace(
                "  ", " "
            )
    elif pt == "pass":
        if play.sack:
            sackers = [who[r] for r in ("sack", "half_sack_1", "half_sack_2") if r in who]
            by = f" by {' and '.join(sackers)}" if sackers else ""
            main = f"{name('passer')} is sacked{by} for {yards(play.yards_gained)}."
        elif play.interception:
            phrase = pass_phrase(play.pass_length, play.pass_location)
            thrown = f"throws {phrase} and is" if phrase else "is"
            main = f"{name('passer')} {thrown} intercepted by {name('interception')}!"
            if play.return_yards:
                main += f" Returned {yards(play.return_yards)}."
        elif play.complete_pass:
            phrase = pass_phrase(play.pass_length, play.pass_location)
            where = f" {phrase}" if phrase else ""
            main = (
                f"{name('passer')} hits {name('receiver')}{where} for {yards(play.yards_gained)}."
            )
        else:
            phrase = pass_phrase(play.pass_length, play.pass_location)
            where = f" {phrase}" if phrase else ""
            target = f" for {who['receiver']}" if "receiver" in who else ""
            main = f"{name('passer')}'s pass{where}{target} falls incomplete."

    extras: list[str] = []
    if play.fumble:
        if play.fumble_lost:
            rec = f" by {who['fumble_recovery_1']}" if "fumble_recovery_1" in who else ""
            extras.append(f"Fumble! Recovered{rec} for the {defense}.")
        else:
            extras.append("Fumble, but the offense hangs on.")
    if play.touchdown:
        scorer = (
            teams.get(play.posteam or "", "")
            if not (play.interception or play.fumble_lost)
            else defense
        )
        extras.append(f"Touchdown, {scorer}!" if scorer else "Touchdown!")
    elif play.safety:
        extras.append("Safety!")
    elif play.first_down and pt in ("run", "pass"):
        extras.append("First down.")
    if play.penalty:
        on = teams.get(play.penalty_team or "", "field")
        player = f" ({who['penalty']})" if "penalty" in who else ""
        kind_text = play.penalty_type or "a foul"
        dist = f", {play.penalty_yards} yards" if play.penalty_yards else ""
        extras.append(f"Flag on the {on}{player}: {kind_text}{dist}.")
        if play.play_type == "no_play":
            extras.append("No play.")

    text = " ".join(t for t in (main, *extras) if t) or f"The {offense} line up."
    return text[0].upper() + text[1:]
