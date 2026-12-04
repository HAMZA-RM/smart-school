import os
import secrets
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

from models import Classroom, Filiere, Module, db
from routes.auth import auth_bp
from routes.classes import classes_bp
from routes.courses import courses_bp, materials_bp
from routes.assignments import assignments_bp, submissions_bp
from routes.attendance import attendance_bp, justification_bp
from routes.schedule import schedule_bp
from routes.video import video_bp
from routes.admin_requests import admin_requests_bp

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR.parent / "frontend"


def _secret_key():
    configured = os.environ.get("SECRET_KEY", "").strip()
    if configured:
        return configured
    if os.environ.get("APP_ENV", "development").lower() == "production":
        raise RuntimeError("SECRET_KEY must be configured when APP_ENV=production.")
    key_file = BASE_DIR / ".secret_key"
    if not key_file.exists():
        key_file.write_text(secrets.token_hex(32), encoding="utf-8")
    return key_file.read_text(encoding="utf-8").strip()


def create_app(test_config=None):
    app = Flask(__name__)
    production = os.environ.get("APP_ENV", "development").lower() == "production"
    app.config.update(
        SECRET_KEY=_secret_key(),
        SQLALCHEMY_DATABASE_URI=f"sqlite:///{BASE_DIR / 'school.db'}",
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get("SESSION_COOKIE_SECURE", str(production)).lower() in ("1", "true", "yes"),
        APP_ENV="production" if production else "development",
        TEACHER_SIGNUP_CODE=os.environ.get("TEACHER_SIGNUP_CODE"),
        MAX_CONTENT_LENGTH=32 * 1024 * 1024,
        UPLOAD_FOLDER=str(BASE_DIR.parent / "uploads"),
    )
    if test_config:
        app.config.update(test_config)
    allowed_origins = [origin.strip() for origin in os.environ.get("CORS_ORIGINS", "").split(",") if origin.strip()]
    if allowed_origins:
        CORS(app, origins=allowed_origins, supports_credentials=True)

    @app.before_request
    def protect_api_mutations():
        if request.path.startswith("/api/") and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            if request.headers.get("X-SmartSchool-Request") != "1":
                return jsonify(error="Requête refusée : protection CSRF."), 403

    @app.after_request
    def security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        return response
    db.init_app(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(classes_bp)
    app.register_blueprint(courses_bp)
    app.register_blueprint(materials_bp)
    app.register_blueprint(assignments_bp)
    app.register_blueprint(submissions_bp)
    app.register_blueprint(attendance_bp)
    app.register_blueprint(justification_bp)
    app.register_blueprint(schedule_bp)
    app.register_blueprint(video_bp)
    app.register_blueprint(admin_requests_bp)

    @app.get("/health")
    def health():
        return jsonify(status="ok")

    @app.get("/")
    def index():
        return send_from_directory(FRONTEND_DIR, "index.html")

    @app.get("/<path:filename>")
    def frontend_file(filename):
        return send_from_directory(FRONTEND_DIR, filename)

    with app.app_context():
        db.create_all()
        columns = {row[1] for row in db.session.execute(db.text("PRAGMA table_info(classrooms)")).all()}
        if "filiere_id" not in columns:
            db.session.execute(db.text("ALTER TABLE classrooms ADD COLUMN filiere_id INTEGER REFERENCES filieres(id)"))
        if "module_id" not in columns:
            db.session.execute(db.text("ALTER TABLE classrooms ADD COLUMN module_id INTEGER REFERENCES modules(id)"))
        for classroom in Classroom.query.filter(Classroom.filiere_id.is_(None)).all():
            filiere_name = "À classer"
            filiere = Filiere.query.filter_by(teacher_id=classroom.teacher_id, name=filiere_name).first()
            if filiere is None:
                filiere = Filiere(teacher_id=classroom.teacher_id, name=filiere_name)
                db.session.add(filiere)
                db.session.flush()
            module_name = classroom.subject or "Autre module"
            module = Module.query.filter_by(filiere_id=filiere.id, name=module_name).first()
            if module is None:
                module = Module(filiere_id=filiere.id, name=module_name)
                db.session.add(module)
                db.session.flush()
            classroom.filiere_id = filiere.id
            classroom.module_id = module.id
        db.session.commit()
    return app


app = create_app()
