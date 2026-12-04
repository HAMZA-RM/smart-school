import secrets
import string
import time
from urllib.parse import urlencode

import qrcode
from flask import Blueprint, current_app, jsonify, request
from itsdangerous import BadSignature, URLSafeSerializer
from qrcode.image.svg import SvgPathImage
from sqlalchemy import func

from models import Classroom, Enrollment, Filiere, Module, User, db
from routes.common import login_required

classes_bp = Blueprint("classes", __name__, url_prefix="/api/classes")
QR_TOKEN_SALT = "smart-school-class-invite-v1"


def make_invite_code():
    alphabet = string.ascii_uppercase + string.digits
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(7))
        if not Classroom.query.filter_by(invite_code=code).first():
            return code


def serialize_classroom(classroom):
    count = Enrollment.query.filter_by(classroom_id=classroom.id).count()
    return classroom.public_data(student_count=count)


def invite_token_serializer():
    return URLSafeSerializer(current_app.config["SECRET_KEY"], salt=QR_TOKEN_SALT)


@classes_bp.get("")
@login_required
def list_classes(user):
    if user.role == "teacher":
        classrooms = Classroom.query.filter_by(teacher_id=user.id).order_by(Classroom.created_at.desc()).all()
    else:
        classrooms = (Classroom.query.join(Enrollment).filter(Enrollment.student_id == user.id)
                      .order_by(Classroom.created_at.desc()).all())
    return jsonify(classes=[serialize_classroom(classroom) for classroom in classrooms])


@classes_bp.post("")
@login_required
def create_class(user):
    if user.role != "teacher":
        return jsonify(error="Seul un enseignant peut créer une classe."), 403
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    filiere_name = str(data.get("filiere", "")).strip().upper()
    module_name = str(data.get("module", data.get("subject", ""))).strip()
    if not name or len(name) > 120 or filiere_name not in {"GRS", "GE"} or not module_name or len(module_name) > 120:
        return jsonify(error="Le nom de la classe et le module sont obligatoires. La filière doit être GRS ou GE."), 400
    filiere = Filiere.query.filter_by(teacher_id=user.id, name=filiere_name).first()
    if filiere is None:
        filiere = Filiere(teacher_id=user.id, name=filiere_name)
        db.session.add(filiere)
        db.session.flush()
    module = Module.query.filter_by(filiere_id=filiere.id, name=module_name).first()
    if module is None:
        module = Module(filiere_id=filiere.id, name=module_name)
        db.session.add(module)
        db.session.flush()
    classroom = Classroom(name=name, subject=module_name, invite_code=make_invite_code(), teacher_id=user.id,
                          filiere_id=filiere.id, module_id=module.id)
    db.session.add(classroom)
    db.session.commit()
    return jsonify(classroom=serialize_classroom(classroom)), 201


@classes_bp.put("/<int:classroom_id>")
@login_required
def update_class(user, classroom_id):
    classroom = db.session.get(Classroom, classroom_id)
    if not classroom:
        return jsonify(error="Classe introuvable."), 404
    if user.role != "teacher" or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut modifier cette classe."), 403

    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    filiere_name = str(data.get("filiere", "")).strip().upper()
    module_name = str(data.get("module", "")).strip()
    if not name or len(name) > 120 or filiere_name not in {"GRS", "GE"} or not module_name or len(module_name) > 120:
        return jsonify(error="Le nom de la classe et le module sont obligatoires. La filière doit être GRS ou GE."), 400

    filiere = Filiere.query.filter_by(teacher_id=user.id, name=filiere_name).first()
    if filiere is None:
        filiere = Filiere(teacher_id=user.id, name=filiere_name)
        db.session.add(filiere)
        db.session.flush()
    module = Module.query.filter_by(filiere_id=filiere.id, name=module_name).first()
    if module is None:
        module = Module(filiere_id=filiere.id, name=module_name)
        db.session.add(module)
        db.session.flush()

    classroom.name = name
    classroom.subject = module_name
    classroom.filiere_id = filiere.id
    classroom.module_id = module.id
    db.session.commit()
    return jsonify(classroom=serialize_classroom(classroom))


@classes_bp.get("/<int:classroom_id>/invite-qr")
@login_required
def get_invite_qr(user, classroom_id):
    classroom = db.session.get(Classroom, classroom_id)
    if not classroom:
        return jsonify(error="Classe introuvable."), 404
    if user.role != "teacher" or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut afficher le QR d’invitation."), 403

    issued_at = time.time()
    refresh_at = issued_at + 30
    expires_at = issued_at + 90
    token = invite_token_serializer().dumps({
        "classroom_id": classroom.id,
        "issued_at": issued_at,
        "expires_at": expires_at,
        "nonce": secrets.token_urlsafe(8),
    })
    join_url = f"{request.host_url.rstrip('/')}/pages/join.html?{urlencode({'token': token})}"

    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=3, box_size=5)
    qr.add_data(join_url)
    qr.make(fit=True)
    svg = qr.make_image(image_factory=SvgPathImage).to_string(encoding="unicode")
    return jsonify(svg=svg, join_url=join_url, refresh_at=refresh_at, expires_at=expires_at, classroom=classroom.name)


@classes_bp.post("/join-qr")
@login_required
def join_class_with_qr(user):
    if user.role != "student":
        return jsonify(error="Seul un étudiant peut rejoindre une classe avec ce QR."), 403
    data = request.get_json(silent=True) or {}
    token = str(data.get("token", ""))
    if not token or len(token) > 4096:
        return jsonify(error="QR d’invitation invalide."), 400
    try:
        payload = invite_token_serializer().loads(token)
    except BadSignature:
        return jsonify(error="QR d’invitation invalide."), 400
    if not isinstance(payload, dict) or not isinstance(payload.get("expires_at"), (int, float)):
        return jsonify(error="QR d’invitation invalide."), 400
    if payload["expires_at"] <= time.time():
        return jsonify(error="Ce QR a expiré. Demande à l’enseignant d’en afficher un nouveau."), 410

    classroom = db.session.get(Classroom, payload.get("classroom_id"))
    if not classroom:
        return jsonify(error="Cette classe n’existe plus."), 404
    if Enrollment.query.filter_by(classroom_id=classroom.id, student_id=user.id).first():
        return jsonify(error="Tu fais déjà partie de cette classe."), 409
    db.session.add(Enrollment(classroom_id=classroom.id, student_id=user.id))
    db.session.commit()
    return jsonify(classroom=serialize_classroom(classroom)), 201


@classes_bp.post("/join")
@login_required
def join_class(user):
    if user.role != "student":
        return jsonify(error="Seul un étudiant peut rejoindre une classe avec un code."), 403
    data = request.get_json(silent=True) or {}
    code = str(data.get("invite_code", "")).strip().upper()
    classroom = Classroom.query.filter(func.upper(Classroom.invite_code) == code).first()
    if not classroom:
        return jsonify(error="Code de classe introuvable."), 404
    if Enrollment.query.filter_by(classroom_id=classroom.id, student_id=user.id).first():
        return jsonify(error="Tu fais déjà partie de cette classe."), 409
    enrollment = Enrollment(classroom_id=classroom.id, student_id=user.id)
    db.session.add(enrollment)
    db.session.commit()
    return jsonify(classroom=serialize_classroom(classroom)), 201


@classes_bp.get("/<int:classroom_id>")
@login_required
def get_class(user, classroom_id):
    classroom = db.session.get(Classroom, classroom_id)
    if not classroom:
        return jsonify(error="Classe introuvable."), 404
    allowed = classroom.teacher_id == user.id if user.role == "teacher" else Enrollment.query.filter_by(classroom_id=classroom.id, student_id=user.id).first() is not None
    if not allowed:
        return jsonify(error="Cette classe ne fait pas partie de ton espace."), 403
    return jsonify(classroom=serialize_classroom(classroom))


@classes_bp.get("/<int:classroom_id>/people")
@login_required
def list_people(user, classroom_id):
    classroom = db.session.get(Classroom, classroom_id)
    if not classroom:
        return jsonify(error="Classe introuvable."), 404
    allowed = classroom.teacher_id == user.id if user.role == "teacher" else Enrollment.query.filter_by(classroom_id=classroom.id, student_id=user.id).first() is not None
    if not allowed:
        return jsonify(error="Accès refusé à cette classe."), 403
    students = (User.query.join(Enrollment, Enrollment.student_id == User.id)
                .filter(Enrollment.classroom_id == classroom.id).order_by(User.name).all())
    return jsonify(teacher=classroom.teacher.public_data(), students=[person.public_data() for person in students])


@classes_bp.delete("/<int:classroom_id>")
@login_required
def delete_class(user, classroom_id):
    classroom = db.session.get(Classroom, classroom_id)
    if not classroom:
        return jsonify(error="Classe introuvable."), 404
    if user.role != "teacher" or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut supprimer cette classe."), 403
    db.session.delete(classroom)
    db.session.commit()
    return jsonify(message="Classe supprimée.")
