from fb.nfl.pacing import (
    MAX_SPEED,
    MIN_SPEED,
    clamp_speed,
    due,
    lengthen,
    position,
    shorten,
)


def test_position_is_real_time_since_the_origin_times_speed() -> None:
    assert position(100.0, 130.0, 2.0) == 60.0
    assert position(100.0, 90.0, 2.0) == 0.0  # not started yet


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


def test_lengthen_undoes_shorten_and_takes_a_cut_back_to_its_start() -> None:
    periods = [(10, 100, 10), (300, 400, 20)]
    cut, back = shorten(periods, before=1), lengthen(periods, before=1)
    for t in (0, 5, 10, 18, 99.5, 100, 250, 310, 399.5, 410):
        assert cut(back(cut(t))) == cut(t)
    assert back(cut(50)) == 19  # inside the cut: where it starts
    assert back(cut(120)) == 120
