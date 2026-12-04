from functools import wraps

from flask import jsonify, session

from models import User, db


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user_id = session.get("user_id")
        user = db.session.get(User, user_id) if user_id else None
        if not user:
            session.clear()
            return jsonify(error="Authentification requise."), 401
        return view(user, *args, **kwargs)
    return wrapped
