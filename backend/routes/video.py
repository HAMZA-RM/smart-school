from flask import Blueprint, jsonify

from routes.common import login_required
from routes.courses import accessible_class

video_bp = Blueprint("video", __name__, url_prefix="/api/classes")


def room(classroom):
    return f"https://meet.jit.si/smart-school-{classroom.invite_code.lower()}"


@video_bp.get("/<int:classroom_id>/video")
@login_required
def get_video_room(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    return jsonify(room_url=room(classroom), classroom=classroom.name)


@video_bp.post("/<int:classroom_id>/video/start")
@login_required
def start_video_room(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if not classroom or user.role != "teacher" or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut lancer le cours en ligne."), 403
    return jsonify(room_url=room(classroom), classroom=classroom.name, started=True)
