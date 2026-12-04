"""Create a French-language dataset for local demonstrations."""
import secrets
import string
from datetime import datetime, timedelta, timezone

from werkzeug.security import generate_password_hash

from app import app
from models import Announcement, Assignment, Classroom, CourseMaterial, Enrollment, Filiere, Module, ScheduleEntry, User, db


def invite_code():
    return "".join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(7))


def get_or_create_user(name, email, role):
    user = User.query.filter_by(email=email).first()
    if not user:
        user = User(name=name, email=email, role=role, password_hash=generate_password_hash("DemoPass123!"))
        db.session.add(user)
        db.session.flush()
    return user


with app.app_context():
    teachers = [
        get_or_create_user("Nadia El Amrani", "nadia.teacher@demo.school", "teacher"),
        get_or_create_user("Youssef Benali", "youssef.teacher@demo.school", "teacher"),
    ]
    students = [get_or_create_user(name, f"student{i}@demo.school", "student")
                for i, name in enumerate(("Salma Alaoui", "Adam Idrissi", "Ines Tazi", "Omar Berrada", "Lina Fassi"), 1)]
    definitions = [
        ("Sciences · 2e année", "GRS", "Biologie", teachers[0], students[:3], "Bienvenue en GRS !", "Introduction à la biologie"),
        ("Français · Groupe B", "GE", "Français", teachers[1], students[2:], "Bienvenue en GE !", "Lire et comprendre un texte"),
    ]
    for name, filiere_name, module_name, teacher, members, announcement_text, assignment_title in definitions:
        filiere = Filiere.query.filter_by(teacher_id=teacher.id, name=filiere_name).first()
        if not filiere:
            filiere = Filiere(teacher_id=teacher.id, name=filiere_name)
            db.session.add(filiere)
            db.session.flush()
        module = Module.query.filter_by(filiere_id=filiere.id, name=module_name).first()
        if not module:
            module = Module(filiere_id=filiere.id, name=module_name)
            db.session.add(module)
            db.session.flush()
        classroom = Classroom.query.filter_by(name=name, teacher_id=teacher.id).first()
        if not classroom:
            classroom = Classroom(name=name, subject=module_name, invite_code=invite_code(), teacher_id=teacher.id,
                                  filiere_id=filiere.id, module_id=module.id)
            db.session.add(classroom)
            db.session.flush()
        else:
            classroom.subject = module_name
            classroom.filiere_id = filiere.id
            classroom.module_id = module.id
        if not Announcement.query.filter_by(classroom_id=classroom.id).first():
            db.session.add(Announcement(classroom_id=classroom.id, author_id=teacher.id, content=announcement_text))
        if not CourseMaterial.query.filter_by(classroom_id=classroom.id).first():
            db.session.add(CourseMaterial(classroom_id=classroom.id, teacher_id=teacher.id, chapter="Chapitre 1",
                                          title="Support de cours", description="Ressource de démonstration à consulter.",
                                          external_url="https://www.khanacademy.org/"))
        if not Assignment.query.filter_by(classroom_id=classroom.id).first():
            db.session.add(Assignment(classroom_id=classroom.id, teacher_id=teacher.id, title=assignment_title,
                                      kind="homework", description="Répondre aux questions du support.",
                                      due_at=(datetime.now(timezone.utc) + timedelta(days=7)).replace(tzinfo=None), max_grade=20))
        if not ScheduleEntry.query.filter_by(classroom_id=classroom.id).first():
            db.session.add(ScheduleEntry(classroom_id=classroom.id, weekday=1, start_time="10:00",
                                         end_time="11:30", title=module_name, location="Salle 2"))
        for student in members:
            if not Enrollment.query.filter_by(classroom_id=classroom.id, student_id=student.id).first():
                db.session.add(Enrollment(classroom_id=classroom.id, student_id=student.id))
    db.session.commit()
    print("Données de démo prêtes (2 enseignants, 5 étudiants, 2 classes).")
    print("Mot de passe commun : DemoPass123!")
