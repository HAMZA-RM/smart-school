from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4

from flask import Blueprint, current_app, jsonify, request, send_from_directory
from werkzeug.utils import secure_filename

from models import Announcement, Classroom, Comment, CourseMaterial, Enrollment, User, db
from routes.common import login_required

courses_bp = Blueprint("courses", __name__, url_prefix="/api/classes")
materials_bp = Blueprint("materials", __name__, url_prefix="/api/materials")
ALLOWED_EXTENSIONS = {"pdf", "ppt", "pptx", "doc", "docx", "odt", "mp4", "mov", "webm", "png", "jpg", "jpeg", "txt"}


def accessible_class(user, classroom_id):
    classroom = db.session.get(Classroom, classroom_id)
    if not classroom:
        return None
    if user.role == "teacher" and classroom.teacher_id == user.id:
        return classroom
    if user.role == "student" and Enrollment.query.filter_by(classroom_id=classroom_id, student_id=user.id).first():
        return classroom
    return False


def material_json(material):
    return {"id": material.id, "chapter": material.chapter, "title": material.title,
            "description": material.description, "file_url": f"/api/materials/{material.id}/download" if material.file_path else None,
            "external_url": material.external_url, "created_at": material.created_at.isoformat()}


def announcement_json(announcement):
    return {"id": announcement.id, "content": announcement.content,
            "author": announcement.author.name, "author_role": announcement.author.role,
            "created_at": announcement.created_at.isoformat(),
            "comments": [{"id": comment.id, "content": comment.content, "author": comment.author.name,
                          "created_at": comment.created_at.isoformat()} for comment in announcement.comments]}


@courses_bp.get("/<int:classroom_id>/materials")
@login_required
def list_materials(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    materials = CourseMaterial.query.filter_by(classroom_id=classroom_id).order_by(CourseMaterial.chapter, CourseMaterial.created_at.desc()).all()
    return jsonify(materials=[material_json(item) for item in materials])


@courses_bp.post("/<int:classroom_id>/materials")
@login_required
def create_material(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if user.role != "teacher" or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut publier un cours."), 403
    title = request.form.get("title", "").strip()
    chapter = request.form.get("chapter", "").strip()
    description = request.form.get("description", "").strip()
    external_url = request.form.get("external_url", "").strip()
    upload = request.files.get("file")
    if not title or len(title) > 160 or not chapter or len(chapter) > 120:
        return jsonify(error="Le titre et le chapitre sont obligatoires."), 400
    if not external_url and (not upload or not upload.filename):
        return jsonify(error="Ajoute un lien ou un fichier de cours."), 400
    if external_url and (urlparse(external_url).scheme not in ("http", "https") or not urlparse(external_url).netloc):
        return jsonify(error="Le lien doit commencer par http:// ou https://."), 400
    saved_path = None
    if upload and upload.filename:
        filename = secure_filename(upload.filename)
        extension = Path(filename).suffix.lower().lstrip(".")
        if extension not in ALLOWED_EXTENSIONS:
            return jsonify(error="Type de fichier non accepté."), 400
        upload_dir = Path(current_app.config.get("UPLOAD_FOLDER", current_app.root_path + "/../uploads")) / "course_materials"
        upload_dir.mkdir(parents=True, exist_ok=True)
        saved_name = f"{uuid4().hex}_{filename}"
        upload.save(upload_dir / saved_name)
        saved_path = f"course_materials/{saved_name}"
    material = CourseMaterial(classroom_id=classroom_id, teacher_id=user.id, chapter=chapter,
                              title=title, description=description or None, file_path=saved_path,
                              external_url=external_url or None)
    db.session.add(material)
    db.session.commit()
    return jsonify(material=material_json(material)), 201


@materials_bp.get("/<int:material_id>/download")
@login_required
def download_material(user, material_id):
    material = db.session.get(CourseMaterial, material_id)
    if not material:
        return jsonify(error="Fichier introuvable."), 404
    classroom = accessible_class(user, material.classroom_id)
    if not classroom:
        return jsonify(error="Accès refusé à ce fichier."), 403
    root = Path(current_app.config.get("UPLOAD_FOLDER", current_app.root_path + "/../uploads"))
    return send_from_directory(root, material.file_path.replace("\\", "/"), as_attachment=True)


@courses_bp.get("/<int:classroom_id>/announcements")
@login_required
def list_announcements(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    items = Announcement.query.filter_by(classroom_id=classroom_id).order_by(Announcement.created_at.desc()).all()
    return jsonify(announcements=[announcement_json(item) for item in items])


@courses_bp.post("/<int:classroom_id>/announcements")
@login_required
def create_announcement(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if user.role != "teacher" or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut publier une annonce."), 403
    content = str((request.get_json(silent=True) or {}).get("content", "")).strip()
    if not content or len(content) > 5000:
        return jsonify(error="L’annonce est obligatoire (5 000 caractères maximum)."), 400
    item = Announcement(classroom_id=classroom_id, author_id=user.id, content=content)
    db.session.add(item)
    db.session.commit()
    return jsonify(announcement=announcement_json(item)), 201


@courses_bp.post("/announcements/<int:announcement_id>/comments")
@login_required
def create_comment(user, announcement_id):
    announcement = db.session.get(Announcement, announcement_id)
    if not announcement:
        return jsonify(error="Annonce introuvable."), 404
    classroom = accessible_class(user, announcement.classroom_id)
    if not classroom:
        return jsonify(error="Accès refusé à cette annonce."), 403
    content = str((request.get_json(silent=True) or {}).get("content", "")).strip()
    if not content or len(content) > 2000:
        return jsonify(error="Le commentaire est obligatoire (2 000 caractères maximum)."), 400
    comment = Comment(announcement_id=announcement_id, author_id=user.id, content=content)
    db.session.add(comment)
    db.session.commit()
    return jsonify(comment={"id": comment.id, "content": comment.content, "author": user.name,
                            "created_at": comment.created_at.isoformat()}), 201


@courses_bp.patch("/announcements/<int:announcement_id>")
@login_required
def update_announcement(user, announcement_id):
    item = db.session.get(Announcement, announcement_id)
    if not item:
        return jsonify(error="Annonce introuvable."), 404
    if user.role != "teacher" or item.classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut modifier cette annonce."), 403
    content = str((request.get_json(silent=True) or {}).get("content", "")).strip()
    if not content or len(content) > 5000:
        return jsonify(error="L’annonce est obligatoire (5 000 caractères maximum)."), 400
    item.content = content
    db.session.commit()
    return jsonify(announcement=announcement_json(item))


@courses_bp.delete("/announcements/<int:announcement_id>")
@login_required
def delete_announcement(user, announcement_id):
    item = db.session.get(Announcement, announcement_id)
    if not item:
        return jsonify(error="Annonce introuvable."), 404
    if user.role != "teacher" or item.classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut supprimer cette annonce."), 403
    db.session.delete(item)
    db.session.commit()
    return jsonify(message="Annonce supprimée.")
