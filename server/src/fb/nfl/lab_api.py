"""Dev-only routes for the lab's Downs page (`web/src/lab/downs.ts`): the
contract's real partial calls, and completion on demand, so a change to
`complete.py` shows on reload with any seed; and a sweep's downs exactly as
it drew them, one at a time from the `fb sample` file FB_LAB_SAMPLE names
(read on each request, so a new sample shows on reload).

Off unless `Settings.dev` (FB_DEV=1, set by the server's `vp run dev`):
then every route is a 404. The routes stay in the OpenAPI document so the
web has their types. They only ever send the contract's partials (people
`p1..`, contract.py), echo what was posted, or a sample's down (which names
no game or person, sample.py): never a gsis id.
"""

import json
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException

from fb.nfl import contract
from fb.nfl.call import PartialCall
from fb.nfl.complete import Styles, complete, length
from fb.nfl.wire import LabCompleted, LabCompleteIn


def slug(id_: str) -> str:
    """A down's id as a URL has it: lower case, each run of anything else one dash
    (the lab's `slug`, downs.ts)."""
    return re.sub(r"[^a-z0-9]+", "-", id_.lower()).strip("-")


def sampled(sample: Path, down: str) -> LabCompleted | None:
    """The sample's down with this id (or its slug), as the sample has it: completed."""
    want = slug(down)
    with sample.open() as f:
        for line in f:
            item = json.loads(line)
            if slug(item["call"]["id"]) == want:
                return LabCompleted(
                    call=item["call"], length=item["length"], notes=item["notes"], people={}
                )
    return None


def lab_router(enabled: bool, sample: Path | None = None) -> APIRouter:
    router = APIRouter(prefix="/api/lab")

    def dev_only() -> None:
        if not enabled:
            raise HTTPException(status_code=404, detail="the lab routes are off (FB_DEV=1)")

    @router.get("/partials")
    def partials() -> list[PartialCall]:
        dev_only()
        return contract.partials()

    @router.post("/complete")
    def complete_one(body: LabCompleteIn) -> LabCompleted:
        dev_only()
        done = complete(body.partial, Styles(), body.seed)
        return LabCompleted(
            call=done.call, length=length(done.call), notes=done.notes, people=done.people
        )

    @router.get("/sample/{down}")
    def sample_down(down: str) -> LabCompleted:
        dev_only()
        if sample is None or not sample.is_file():
            raise HTTPException(status_code=404, detail="no sample: set FB_LAB_SAMPLE to a file")
        got = sampled(sample, down)
        if got is None:
            raise HTTPException(status_code=404, detail=f"no down {down} in {sample.name}")
        return got

    return router
