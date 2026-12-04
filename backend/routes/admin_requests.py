from datetime import date

from flask import Blueprint, jsonify, request

from models import AdminServiceRequest, db
from routes.common import login_required

admin_requests_bp = Blueprint("admin_requests", __name__, url_prefix="/api/admin-requests")
REQUEST_TYPES = {"reservation", "insurance", "document", "message"}
RESOURCES = {"room", "field"}
DOCUMENT_TYPES = {"enrollment", "attendance", "grades", "other"}


def serialize(item):
    return {
        "id": item.id,
        "type": item.request_type,
        "resource": item.resource,
        "date": item.requested_date.isoformat() if item.requested_date else None,
        "time": item.time_slot,
        "document": item.document_type,
        "message": item.message,
        "response": item.admin_response,
        "student_name": item.student.name,
        "status": item.status,
        "created_at": item.created_at.isoformat(),
    }


@admin_requests_bp.get("")
@login_required
def list_my_requests(user):
    query = AdminServiceRequest.query
    if user.role == "student":
        query = query.filter_by(student_id=user.id)
    elif user.role != "teacher":
        return jsonify(error="Accès refusé."), 403
    rows = query.order_by(AdminServiceRequest.created_at.desc()).all()
    return jsonify(requests=[serialize(item) for item in rows])


@admin_requests_bp.patch("/<int:request_id>")
@login_required
def update_request(user, request_id):
    if user.role != "teacher":
        return jsonify(error="La réponse aux demandes est réservée à l’administration."), 403
    item = db.session.get(AdminServiceRequest, request_id)
    if item is None:
        return jsonify(error="Demande introuvable."), 404
    data = request.get_json(silent=True) or {}
    status = str(data.get("status", "")).strip()
    response = str(data.get("response", "")).strip() or None
    if status not in {"pending", "accepted", "rejected", "completed"}:
        return jsonify(error="Choisis un état valide."), 400
    if response and len(response) > 2000:
        return jsonify(error="La réponse est trop longue (2 000 caractères maximum)."), 400
    item.status = status
    item.admin_response = response
    db.session.commit()
    return jsonify(request=serialize(item))


@admin_requests_bp.post("")
@login_required
def create_request(user):
    if user.role != "student":
        return jsonify(error="Seuls les étudiants peuvent envoyer ces demandes."), 403
    data = request.get_json(silent=True) or {}
    request_type = str(data.get("type", "")).strip()
    if request_type not in REQUEST_TYPES:
        return jsonify(error="Choisis un type de demande valide."), 400

    resource = str(data.get("resource", "")).strip() or None
    document = str(data.get("document", "")).strip() or None
    message = str(data.get("message", "")).strip() or None
    time_slot = str(data.get("time", "")).strip() or None
    requested_date = None

    if request_type == "reservation":
        if resource not in RESOURCES:
            return jsonify(error="Choisis une salle ou le terrain."), 400
        try:
            requested_date = date.fromisoformat(str(data.get("date", "")))
        except ValueError:
            return jsonify(error="Choisis le jour souhaité."), 400
        if not time_slot or len(time_slot) > 80:
            return jsonify(error="Indique l’horaire souhaité."), 400
    elif request_type == "document" and document not in DOCUMENT_TYPES:
        return jsonify(error="Choisis le document souhaité."), 400
    elif request_type in {"insurance", "message"} and not message:
        message = "Demande d’information sur l’assurance." if request_type == "insurance" else None
        if request_type == "message":
            return jsonify(error="Écris ton message à l’administration."), 400

    if message and len(message) > 3000:
        return jsonify(error="Le message est trop long (3 000 caractères maximum)."), 400

    item = AdminServiceRequest(
        student_id=user.id,
        request_type=request_type,
        resource=resource,
        requested_date=requested_date,
        time_slot=time_slot,
        document_type=document,
        message=message,
    )
    db.session.add(item)
    db.session.commit()
    return jsonify(request=serialize(item)), 201
