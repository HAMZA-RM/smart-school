import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from flask import Blueprint, current_app, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from models import PasswordResetRequest, User, db
from routes.common import login_required

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_auth_attempts = defaultdict(deque)


def _auth_rate_limited():
    now = time.monotonic()
    key = (request.endpoint, request.remote_addr or "unknown")
    attempts = _auth_attempts[key]
    while attempts and now - attempts[0] >= 60:
        attempts.popleft()
    if len(attempts) >= 10:
        return True
    attempts.append(now)
    return False


@auth_bp.post("/register")
def register():
    if _auth_rate_limited():
        return jsonify(error="Trop de tentatives. Réessaie dans une minute."), 429
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    role = data.get("role")
    teacher_code = str(data.get("teacher_code", ""))

    if not name or len(name) > 100:
        return jsonify(error="Le nom est obligatoire (100 caractères maximum)."), 400
    if not EMAIL_RE.match(email):
        return jsonify(error="Adresse e-mail invalide."), 400
    if len(password) < 8:
        return jsonify(error="Le mot de passe doit contenir au moins 8 caractères."), 400
    if role not in ("teacher", "student"):
        return jsonify(error="Le rôle doit être teacher ou student."), 400
    if role == "teacher" and current_app.config.get("APP_ENV") == "production":
        expected_code = current_app.config.get("TEACHER_SIGNUP_CODE")
        if not expected_code or not secrets.compare_digest(teacher_code, expected_code):
            return jsonify(error="Code d’invitation enseignant invalide."), 403
    if User.query.filter_by(email=email).first():
        return jsonify(error="Cette adresse e-mail est déjà utilisée."), 409

    user = User(name=name, email=email, password_hash=generate_password_hash(password), role=role)
    db.session.add(user)
    db.session.commit()
    session.clear()
    session["user_id"] = user.id
    return jsonify(user=user.public_data()), 201


@auth_bp.post("/login")
def login():
    if _auth_rate_limited():
        return jsonify(error="Trop de tentatives. Réessaie dans une minute."), 429
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    user = User.query.filter_by(email=email).first()
    if not user or not check_password_hash(user.password_hash, password):
        return jsonify(error="E-mail ou mot de passe incorrect."), 401
    session.clear()
    session["user_id"] = user.id
    return jsonify(user=user.public_data())


@auth_bp.post("/password-reset-requests")
def request_password_reset():
    if _auth_rate_limited():
        return jsonify(error="Trop de demandes. Réessaie dans une minute."), 429
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    if not EMAIL_RE.match(email):
        return jsonify(error="Saisis une adresse e-mail valide."), 400

    user = User.query.filter_by(email=email).first()
    if user:
        recent_cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
        recent = PasswordResetRequest.query.filter_by(email=email, status="pending").filter(
            PasswordResetRequest.created_at >= recent_cutoff
        ).first()
        if not recent:
            db.session.add(PasswordResetRequest(email=email))
            db.session.commit()
    return jsonify(message="Si un compte correspond à cette adresse, la demande sera traitée par l’administration."), 202


@auth_bp.get("/password-reset-requests")
@login_required
def list_password_reset_requests(user):
    if user.role != "teacher":
        return jsonify(error="Accès réservé à l’administration."), 403
    rows = PasswordResetRequest.query.filter_by(status="pending").order_by(PasswordResetRequest.created_at.asc()).all()
    return jsonify(requests=[{"id": item.id, "email": item.email, "created_at": item.created_at.isoformat()} for item in rows])


@auth_bp.post("/password-reset-requests/<int:request_id>/issue")
@login_required
def issue_temporary_password(user, request_id):
    if user.role != "teacher":
        return jsonify(error="Accès réservé à l’administration."), 403
    data = request.get_json(silent=True) or {}
    if data.get("identity_verified") is not True:
        return jsonify(error="Vérifie l’identité de la personne avant de réinitialiser son accès."), 400
    reset_request = db.session.get(PasswordResetRequest, request_id)
    if not reset_request or reset_request.status != "pending":
        return jsonify(error="Cette demande n’est plus en attente."), 404
    account = User.query.filter_by(email=reset_request.email).first()
    if not account:
        reset_request.status = "closed"
        db.session.commit()
        return jsonify(error="Le compte n’existe plus."), 404

    temporary_password = secrets.token_urlsafe(15)
    account.password_hash = generate_password_hash(temporary_password)
    reset_request.status = "completed"
    reset_request.handled_at = datetime.now(timezone.utc)
    reset_request.handled_by_id = user.id
    db.session.commit()
    return jsonify(message="Mot de passe temporaire créé. Remets-le à la personne après vérification de son identité.", temporary_password=temporary_password)


@auth_bp.post("/logout")
def logout():
    session.clear()
    return jsonify(message="Déconnexion réussie.")


@auth_bp.get("/me")
def me():
    user_id = session.get("user_id")
    user = db.session.get(User, user_id) if user_id else None
    if not user:
        session.clear()
        return jsonify(error="Authentification requise."), 401
    return jsonify(user=user.public_data())


@auth_bp.patch("/profile")
def update_profile():
    user_id = session.get("user_id")
    user = db.session.get(User, user_id) if user_id else None
    if not user:
        return jsonify(error="Authentification requise."), 401
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", user.name)).strip()
    password = str(data.get("password", ""))
    if not name or len(name) > 100:
        return jsonify(error="Le nom est obligatoire (100 caractères maximum)."), 400
    if password and len(password) < 8:
        return jsonify(error="Le nouveau mot de passe doit contenir au moins 8 caractères."), 400
    user.name = name
    if password:
        user.password_hash = generate_password_hash(password)
    db.session.commit()
    return jsonify(user=user.public_data())
