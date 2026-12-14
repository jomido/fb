"""Dev-only routes for the lab's Downs page (`web/src/lab/downs.ts`): the
contract's real partial calls, and completion on demand, so a change to
`complete.py` shows on reload with any seed.

Off unless `Settings.dev` (FB_DEV=1, set by the server's `vp run dev`):
then every route is a 404. The routes stay in the OpenAPI document so the
web has their types. They only ever send the contract's partials (people
`p1..`, contract.py) or echo what was posted: never a gsis id.
"""

from fastapi import APIRouter, HTTPException

from fb.nfl import contract
from fb.nfl.call import PartialCall
from fb.nfl.complete import Styles, complete, length
from fb.nfl.wire import LabCompleted, LabCompleteIn


def lab_router(enabled: bool) -> APIRouter:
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

    return router
