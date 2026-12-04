from datetime import time

from flask import Blueprint, jsonify, request

from models import ScheduleEntry, db
from routes.common import login_required
from routes.courses import accessible_class

schedule_bp = Blueprint("schedule", __name__, url_prefix="/api/classes")


def entry_json(entry):
    return {"id": entry.id, "weekday": entry.weekday, "start_time": entry.start_time,
            "end_time": entry.end_time, "title": entry.title, "location": entry.location}


@schedule_bp.get("/<int:classroom_id>/schedule")
@login_required
def get_schedule(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if classroom is None:
        return jsonify(error="Classe introuvable."), 404
    if classroom is False:
        return jsonify(error="Accès refusé à cette classe."), 403
    entries = ScheduleEntry.query.filter_by(classroom_id=classroom_id).order_by(ScheduleEntry.weekday, ScheduleEntry.start_time).all()
    return jsonify(entries=[entry_json(entry) for entry in entries])


@schedule_bp.post("/<int:classroom_id>/schedule")
@login_required
def create_schedule_entry(user, classroom_id):
    classroom = accessible_class(user, classroom_id)
    if user.role != "teacher" or not classroom or classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut modifier l’emploi du temps."), 403
    data = request.get_json(silent=True) or {}
    try:
        weekday = int(data.get("weekday"))
        start = time.fromisoformat(data.get("start_time", ""))
        end = time.fromisoformat(data.get("end_time", ""))
    except (TypeError, ValueError):
        return jsonify(error="Jour ou horaire invalide."), 400
    title = str(data.get("title", "")).strip()
    if weekday not in range(7) or end <= start or not title or len(title) > 160:
        return jsonify(error="Vérifie le jour, l’horaire et le titre du cours."), 400
    entry = ScheduleEntry(classroom_id=classroom_id, weekday=weekday, start_time=start.strftime("%H:%M"),
                          end_time=end.strftime("%H:%M"), title=title,
                          location=str(data.get("location", "")).strip() or None)
    db.session.add(entry)
    db.session.commit()
    return jsonify(entry=entry_json(entry)), 201


@schedule_bp.delete("/schedule/<int:entry_id>")
@login_required
def delete_schedule_entry(user, entry_id):
    entry = db.session.get(ScheduleEntry, entry_id)
    if not entry:
        return jsonify(error="Créneau introuvable."), 404
    if user.role != "teacher" or entry.classroom.teacher_id != user.id:
        return jsonify(error="Seul l’enseignant propriétaire peut supprimer ce créneau."), 403
    db.session.delete(entry)
    db.session.commit()
    return jsonify(message="Créneau supprimé.")
