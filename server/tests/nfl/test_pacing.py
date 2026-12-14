from fb.nfl.pacing import MAX_SPEED, MIN_SPEED, clamp_speed, due, position, rebase, shorten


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


def test_shorten_cuts_each_long_period_out_of_its_middle_keeping_its_end() -> None:
    cut = shorten([(10, 100, 10), (200, 205, 10), (300, 400, 20)], before=1)
    # 10..100 keeps 10..19 and 99..100; 200..205 is short; 300..400 keeps 300..319, 399..400.
    times = (0, 10, 19, 50, 99, 100, 200, 205, 300, 319, 350, 399, 400, 410)
    assert [cut(t) for t in times] == [
        0, 10, 19, 19, 19, 20, 120, 125, 220, 239, 239, 239, 240, 250,
    ]  # fmt: skip
