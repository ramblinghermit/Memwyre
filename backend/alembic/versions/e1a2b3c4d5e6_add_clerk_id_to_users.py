"""add clerk_id to users

Revision ID: e1a2b3c4d5e6
Revises: 9d23f811c01e
Create Date: 2026-11-26 19:32:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e1a2b3c4d5e6'
down_revision: Union[str, Sequence[str], None] = '9d23f811c01e'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('clerk_id', sa.String(), nullable=True))
        batch_op.create_index(batch_op.f('ix_users_clerk_id'), ['clerk_id'], unique=True)
        batch_op.alter_column('hashed_password', existing_type=sa.String(), nullable=True)


def downgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.alter_column('hashed_password', existing_type=sa.String(), nullable=False)
        batch_op.drop_index(batch_op.f('ix_users_clerk_id'))
        batch_op.drop_column('clerk_id')
