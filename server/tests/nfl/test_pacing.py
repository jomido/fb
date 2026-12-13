from fb.nfl.pacing import MAX_SPEED, MIN_SPEED, clamp_speed, due, position, rebase


def test_position_is_real_time_since_the_origin_times_speed() -> None:
    assert position(100.0, 130.0, 2.0) == 60.0
    assert position(100.0, 90.0, 2.0) == 0.0  # not started yet


def test_rebase_keeps_the_position_when_speed_changes() -> None:
    origin = rebase(100.0, 130.0, 2.0, 8.0)
    assert position(origin, 130.0, 8.0) == 60.0
    assert position(origin, 131.0, 8.0) == 68.0


def test_due_counts_moments_whose_time_has_come() -> None:
    ats = [0.0, 0.0, 6.0, 45.0]
    assert due(ats, 0, 0.0) == 2
    assert due(ats, 2, 44.9) == 3
    assert due(ats, 3, 1000.0) == 4
    assert due(ats, 3, 0.0) == 3  # never goes back


def test_speed_is_clamped() -> None:
    assert clamp_speed(0.01) == MIN_SPEED
    assert clamp_speed(1000) == MAX_SPEED
    assert clamp_speed(10) == 10
