from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

from models import Assignment, Classroom, Enrollment, Submission, db
from routes.courses import ALLOWED_EXTENSIONS, accessible_class
from routes.common import login_required

assignments_bp = Blueprint("assignments", __name__, url_prefix="/api/classes")
submissions_bp = Blueprint("submissions", __name__, url_prefix="/api/submissions")


def assignment_data(assignment, user):
    data = {"id": assignment.id, "title": assignment.title, "description": assignment.description,
            "kind": assignment.kind, "due_at": assignment.due_at.isoformat(), "max_grade": assignment.max_grade,
            "created_at": assignment.created_at.isoformat()}
    if user.role == "student":
        submission = Submission.query.filter_by(assignment_id=assignment.id, student_id=user.id).first()
        data["submission"] = submission_data(submission) if submission else None
    else:
        data["submission_count"] = Submission.query.filter_by(assignment_id=assignment.id).count()
    return data


def submission_data(submission, include_student=False):
    result = {"id": submission.id, "text": submission.text,
              "file_url": f"/api/submissions/{submission.id}/download" if submission.file_path else None,
              "submitted_at": submission.submitted_at.isoformat(), "grade": submission.grade,
              "feedback": submission.feedback}
    if include_student:
        result["student"] = submission.student.public_data()
    return result


@assignments_bp.get("/<int:classroom_id>/assignments")
@login_required
def list_assignments(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    rows = Assignment.query.filter_by(classroom_id=classroom_id).order_by(Assignment.due_at).all()
    result = [assignment_data(row, user) for row in rows]
    if user.role == "teacher":
        for item in result:
            item["submissions"] = [submission_data(sub, include_student=True) for sub in Submission.query.filter_by(assignment_id=item["id"]).order_by(Submission.submitted_at).all()]
    return jsonify(assignments=result)


@assignments_bp.post("/<int:classroom_id>/assignments")
@login_required
def create_assignment(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if user.role != "teacher" or not classroom or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut créer un devoir ou un examen."), 403
    data = request.get_json(silent=True) or {}
    title = str(data.get("title", "")).strip()
    kind = data.get("kind", "homework")
    try:
        due_at = datetime.fromisoformat(str(data.get("due_at", "")).replace("Z", "+00:00"))
        max_grade = float(data.get("max_grade", 20))
    except (ValueError, TypeError):
        return jsonify(error="Date limite ou note maximale invalide."), 400
    if due_at.tzinfo:
        due_at = due_at.astimezone(timezone.utc).replace(tzinfo=None)
    if not title or len(title) > 160 or kind not in ("homework", "exam", "td", "tp") or max_grade <= 0 or max_grade > 1000:
        return jsonify(error="Vérifie le titre, le type et la note maximale."), 400
    row = Assignment(classroom_id=classroom_id, teacher_id=user.id, title=title,
                     description=str(data.get("description", "")).strip() or None,
                     kind=kind, due_at=due_at, max_grade=max_grade)
    db.session.add(row)
    db.session.commit()
    return jsonify(assignment=assignment_data(row, user)), 201


@assignments_bp.post("/assignments/<int:assignment_id>/submit")
@login_required
def submit_assignment(user, assignment_id):
    assignment = db.session.get(Assignment, assignment_id)
    if not assignment:
        return jsonify(error="Devoir introuvable."), 404
    classroom = accessible_class(user, assignment.classroom_id)
    if user.role != "student" or not classroom:
        return jsonify(error="Seul un étudiant inscrit peut déposer un travail."), 403
    text = request.form.get("text", "").strip()
    upload = request.files.get("file")
    if not text and not (upload and upload.filename):
        return jsonify(error="Ajoute un texte ou un fichier."), 400
    path = None
    if upload and upload.filename:
        filename = secure_filename(upload.filename)
        if Path(filename).suffix.lower().lstrip(".") not in ALLOWED_EXTENSIONS:
            return jsonify(error="Type de fichier non accepté."), 400
        folder = Path(current_app.config["UPLOAD_FOLDER"]) / "submissions"
        folder.mkdir(parents=True, exist_ok=True)
        name = f"{uuid4().hex}_{filename}"
        upload.save(folder / name)
        path = f"submissions/{name}"
    row = Submission.query.filter_by(assignment_id=assignment_id, student_id=user.id).first()
    if row is None:
        row = Submission(assignment_id=assignment_id, student_id=user.id)
        db.session.add(row)
    row.text = text or None
    if path:
        row.file_path = path
    row.submitted_at = datetime.utcnow()
    db.session.commit()
    return jsonify(submission=submission_data(row)), 201


@submissions_bp.get("/<int:submission_id>/download")
@login_required
def download_submission(user, submission_id):
    row = db.session.get(Submission, submission_id)
    if not row:
        return jsonify(error="Fichier introuvable."), 404
    classroom = accessible_class(user, row.assignment.classroom_id)
    if not classroom or (user.role == "student" and row.student_id != user.id):
        return jsonify(error="Accès refusé à ce fichier."), 403
    root = current_app.config["UPLOAD_FOLDER"]
    return send_from_directory(root, row.file_path.replace("\\", "/"), as_attachment=True)


@assignments_bp.patch("/submissions/<int:submission_id>/grade")
@login_required
def grade_submission(user, submission_id):
    row = db.session.get(Submission, submission_id)
    if not row:
        return jsonify(error="Dépôt introuvable."), 404
    if user.role != "teacher" or row.assignment.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut noter ce dépôt."), 403
    data = request.get_json(silent=True) or {}
    try:
        grade = float(data.get("grade"))
    except (ValueError, TypeError):
        return jsonify(error="La note doit être numérique."), 400
    if grade < 0 or grade > row.assignment.max_grade:
        return jsonify(error=f"La note doit être comprise entre 0 et {row.assignment.max_grade:g}."), 400
    row.grade = grade
    row.feedback = str(data.get("feedback", "")).strip() or None
    db.session.commit()
    return jsonify(submission=submission_data(row))


@assignments_bp.get("/<int:classroom_id>/grades")
@login_required
def list_grades(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    assignments = Assignment.query.filter_by(classroom_id=classroom_id).all()
    result = []
    for assignment in assignments:
        query = Submission.query.filter_by(assignment_id=assignment.id)
        if user.role == "student":
            query = query.filter_by(student_id=user.id)
        for row in query.filter(Submission.grade.is_not(None)).all():
            result.append({"assignment": assignment.title, "kind": assignment.kind,
                           "student": row.student.public_data() if user.role == "teacher" else None,
                           "grade": row.grade, "max_grade": assignment.max_grade,
                           "feedback": row.feedback, "submitted_at": row.submitted_at.isoformat()})
    graded = [item for item in result if user.role == "student"]
    average = round(sum(item["grade"] / item["max_grade"] * 20 for item in graded) / len(graded), 2) if graded else None
    return jsonify(grades=result, average=average)
