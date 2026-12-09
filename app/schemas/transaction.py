from typing import Literal

from pydantic import BaseModel, Field

class TransactionCreate(BaseModel):
    amount: float = Field(gt=0)
    type: Literal["income", "expense"]
    date: str
    description: str