from datetime import date
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

from models import AbsenceJustification, AttendanceRecord, AttendanceSession, Classroom, Enrollment, db
from routes.common import login_required
from routes.courses import accessible_class

attendance_bp = Blueprint("attendance", __name__, url_prefix="/api/classes")
justification_bp = Blueprint("justifications", __name__, url_prefix="/api/justifications")
PROOF_EXTENSIONS = {"pdf", "png", "jpg", "jpeg"}
ATTENDANCE_STATES = {"present", "absent", "late"}


def session_data(item, user):
    query = AttendanceRecord.query.filter_by(session_id=item.id)
    if user.role == "student":
        query = query.filter_by(student_id=user.id)
    records = query.all()
    return {"id": item.id, "date": item.session_date.isoformat(), "label": item.label,
            "records": [{"student_id": record.student_id, "student_name": record.student.name,
                         "status": record.status} for record in records]}


def justification_data(item):
    return {"id": item.id, "student": item.student.public_data(), "session_id": item.session_id,
            "text": item.text, "file_url": f"/api/justifications/{item.id}/download" if item.file_path else None,
            "status": item.status, "teacher_comment": item.teacher_comment,
            "created_at": item.created_at.isoformat()}


@attendance_bp.get("/<int:classroom_id>/attendance")
@login_required
def list_attendance(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    sessions = AttendanceSession.query.filter_by(classroom_id=classroom_id).order_by(AttendanceSession.session_date.desc()).all()
    return jsonify(sessions=[session_data(item, user) for item in sessions])


@attendance_bp.post("/<int:classroom_id>/attendance")
@login_required
def create_attendance_session(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if user.role != "teacher" or not classroom or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut créer une séance d’appel."), 403
    data = request.get_json(silent=True) or {}
    try:
        session_date = date.fromisoformat(str(data.get("date", "")))
    except ValueError:
        return jsonify(error="La date de la séance est invalide."), 400
    label = str(data.get("label", "")).strip()
    if not label or len(label) > 160:
        return jsonify(error="Le nom de la séance est obligatoire."), 400
    item = AttendanceSession(classroom_id=classroom_id, teacher_id=user.id, session_date=session_date, label=label)
    db.session.add(item)
    db.session.flush()
    for enrollment in Enrollment.query.filter_by(classroom_id=classroom_id).all():
        db.session.add(AttendanceRecord(session_id=item.id, student_id=enrollment.student_id, status="absent"))
    db.session.commit()
    return jsonify(session=session_data(item, user)), 201


@attendance_bp.put("/attendance/<int:session_id>/records")
@login_required
def update_attendance(user, session_id):
    item = db.session.get(AttendanceSession, session_id)
    if not item:
        return jsonify(error="Séance introuvable."), 404
    if user.role != "teacher" or item.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut faire l’appel."), 403
    records = (request.get_json(silent=True) or {}).get("records", [])
    if not isinstance(records, list):
        return jsonify(error="La liste des présences est invalide."), 400
    for entry in records:
        try:
            student_id = int(entry.get("student_id"))
        except (TypeError, ValueError):
            return jsonify(error="Identifiant étudiant invalide."), 400
        status = entry.get("status")
        enrollment = Enrollment.query.filter_by(classroom_id=item.classroom_id, student_id=student_id).first()
        if not enrollment or status not in ATTENDANCE_STATES:
            return jsonify(error="Étudiant ou statut de présence invalide."), 400
        record = AttendanceRecord.query.filter_by(session_id=item.id, student_id=student_id).first()
        if not record:
            record = AttendanceRecord(session_id=item.id, student_id=student_id)
            db.session.add(record)
        record.status = status
    db.session.commit()
    return jsonify(session=session_data(item, user))


@attendance_bp.get("/<int:classroom_id>/justifications")
@login_required
def list_justifications(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    query = AbsenceJustification.query.filter_by(classroom_id=classroom_id)
    if user.role == "student":
        query = query.filter_by(student_id=user.id)
    rows = query.order_by(AbsenceJustification.created_at.desc()).all()
    return jsonify(justifications=[justification_data(item) for item in rows])


@attendance_bp.post("/<int:classroom_id>/justifications")
@login_required
def create_justification(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if user.role != "student" or not classroom:
        return jsonify(error="Seul un étudiant inscrit peut envoyer un justificatif."), 403
    text = request.form.get("text", "").strip()
    upload = request.files.get("file")
    if not text and not (upload and upload.filename):
        return jsonify(error="Ajoute un texte ou un fichier justificatif."), 400
    session_id = request.form.get("session_id") or None
    if session_id:
        attendance = db.session.get(AttendanceSession, int(session_id)) if session_id.isdigit() else None
        if not attendance or attendance.classroom_id != classroom_id:
            return jsonify(error="Séance invalide pour cette classe."), 400
    path = None
    if upload and upload.filename:
        filename = secure_filename(upload.filename)
        if Path(filename).suffix.lower().lstrip(".") not in PROOF_EXTENSIONS:
            return jsonify(error="Le justificatif doit être un PDF ou une image."), 400
        folder = Path(current_app.config["UPLOAD_FOLDER"]) / "absence_proofs"
        folder.mkdir(parents=True, exist_ok=True)
        name = f"{uuid4().hex}_{filename}"
        upload.save(folder / name)
        path = f"absence_proofs/{name}"
    item = AbsenceJustification(classroom_id=classroom_id, student_id=user.id,
                                session_id=int(session_id) if session_id else None,
                                text=text or None, file_path=path)
    db.session.add(item)
    db.session.commit()
    return jsonify(justification=justification_data(item)), 201


@attendance_bp.patch("/justifications/<int:justification_id>/review")
@login_required
def review_justification(user, justification_id):
    item = db.session.get(AbsenceJustification, justification_id)
    if not item:
        return jsonify(error="Justificatif introuvable."), 404
    if user.role != "teacher" or item.classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut examiner ce justificatif."), 403
    data = request.get_json(silent=True) or {}
    status = data.get("status")
    if status not in ("accepted", "rejected"):
        return jsonify(error="Choisis accepté ou refusé."), 400
    item.status = status
    item.teacher_comment = str(data.get("teacher_comment", "")).strip() or None
    db.session.commit()
    return jsonify(justification=justification_data(item))


@justification_bp.get("/<int:justification_id>/download")
@login_required
def download_proof(user, justification_id):
    item = db.session.get(AbsenceJustification, justification_id)
    if not item:
        return jsonify(error="Fichier introuvable."), 404
    if (user.role == "student" and item.student_id != user.id) or (user.role == "teacher" and item.classroom.teacher_id != user.id):
        return jsonify(error="Accès refusé à ce fichier."), 403
    return send_from_directory(current_app.config["UPLOAD_FOLDER"], item.file_path.replace("\\", "/"), as_attachment=True)
