from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import require_user
from app.db import get_session
from app.models import User
from app.services import training

router = APIRouter(prefix="/api/training", tags=["training"])


@router.get("")
async def get_training(user: User = Depends(require_user), session: AsyncSession = Depends(get_session)):
    """The problems for the signed-in player to practise. A session is played in the browser
    from this one answer, and nothing about it is sent back."""
    training.shared_pool.refresh()
    history = training.read_history(await training.recent_problems(session, user.id))
    return training.training_lists(history, training.shared_pool.problems)
