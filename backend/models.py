from datetime import datetime, timezone

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))

    def public_data(self):
        return {"id": self.id, "name": self.name, "email": self.email, "role": self.role}


class Filiere(db.Model):
    __tablename__ = "filieres"
    __table_args__ = (db.UniqueConstraint("teacher_id", "name", name="uq_filiere_teacher_name"),)

    id = db.Column(db.Integer, primary_key=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    teacher = db.relationship("User", backref=db.backref("filieres", cascade="all, delete-orphan"))
    modules = db.relationship("Module", backref="filiere", cascade="all, delete-orphan", order_by="Module.name")


class Module(db.Model):
    __tablename__ = "modules"
    __table_args__ = (db.UniqueConstraint("filiere_id", "name", name="uq_module_filiere_name"),)

    id = db.Column(db.Integer, primary_key=True)
    filiere_id = db.Column(db.Integer, db.ForeignKey("filieres.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)


class Classroom(db.Model):
    __tablename__ = "classrooms"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    subject = db.Column(db.String(120), nullable=False)
    invite_code = db.Column(db.String(12), unique=True, nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    filiere_id = db.Column(db.Integer, db.ForeignKey("filieres.id"), nullable=True, index=True)
    module_id = db.Column(db.Integer, db.ForeignKey("modules.id"), nullable=True, index=True)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    teacher = db.relationship("User", backref="owned_classrooms")
    filiere = db.relationship("Filiere")
    module = db.relationship("Module")

    def public_data(self, student_count=0):
        return {
            "id": self.id, "name": self.name, "subject": self.subject,
            "invite_code": self.invite_code, "teacher": self.teacher.name,
            "teacher_id": self.teacher_id, "student_count": student_count,
            "filiere_id": self.filiere_id,
            "filiere": self.filiere.name if self.filiere else "À classer",
            "module_id": self.module_id,
            "module": self.module.name if self.module else self.subject,
        }


class Enrollment(db.Model):
    __tablename__ = "enrollments"
    __table_args__ = (db.UniqueConstraint("classroom_id", "student_id", name="uq_enrollment_class_student"),)

    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(db.Integer, db.ForeignKey("classrooms.id"), nullable=False, index=True)
    student_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    joined_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    classroom = db.relationship("Classroom", backref=db.backref("enrollments", cascade="all, delete-orphan"))
    student = db.relationship("User", backref="enrollments")


class Announcement(db.Model):
    __tablename__ = "announcements"
    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(db.Integer, db.ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    content = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    classroom = db.relationship("Classroom", backref=db.backref("announcements", cascade="all, delete-orphan"))
    author = db.relationship("User")


class Comment(db.Model):
    __tablename__ = "comments"
    id = db.Column(db.Integer, primary_key=True)
    announcement_id = db.Column(db.Integer, db.ForeignKey("announcements.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    content = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    announcement = db.relationship("Announcement", backref=db.backref("comments", cascade="all, delete-orphan", order_by="Comment.created_at"))
    author = db.relationship("User")


class CourseMaterial(db.Model):
    __tablename__ = "course_materials"
    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(db.Integer, db.ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    chapter = db.Column(db.String(120), nullable=False)
    title = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text, nullable=True)
    file_path = db.Column(db.String(500), nullable=True)
    external_url = db.Column(db.String(1000), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    classroom = db.relationship("Classroom", backref=db.backref("materials", cascade="all, delete-orphan"))
    teacher = db.relationship("User")


class Assignment(db.Model):
    __tablename__ = "assignments"
    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(db.Integer, db.ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    title = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text, nullable=True)
    kind = db.Column(db.String(20), nullable=False)
    due_at = db.Column(db.DateTime, nullable=False)
    max_grade = db.Column(db.Float, nullable=False, default=20)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    classroom = db.relationship("Classroom", backref=db.backref("assignments", cascade="all, delete-orphan"))
    teacher = db.relationship("User")


class Submission(db.Model):
    __tablename__ = "submissions"
    __table_args__ = (db.UniqueConstraint("assignment_id", "student_id", name="uq_submission_assignment_student"),)
    id = db.Column(db.Integer, primary_key=True)
    assignment_id = db.Column(db.Integer, db.ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    text = db.Column(db.Text, nullable=True)
    file_path = db.Column(db.String(500), nullable=True)
    submitted_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    grade = db.Column(db.Float, nullable=True)
    feedback = db.Column(db.Text, nullable=True)
    assignment = db.relationship("Assignment", backref=db.backref("submissions", cascade="all, delete-orphan"))
    student = db.relationship("User")


class AttendanceSession(db.Model):
    __tablename__ = "attendance_sessions"
    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(db.Integer, db.ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    session_date = db.Column(db.Date, nullable=False)
    label = db.Column(db.String(160), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    classroom = db.relationship("Classroom", backref=db.backref("attendance_sessions", cascade="all, delete-orphan"))
    teacher = db.relationship("User")


class AttendanceRecord(db.Model):
    __tablename__ = "attendance_records"
    __table_args__ = (db.UniqueConstraint("session_id", "student_id", name="uq_attendance_session_student"),)
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.Integer, db.ForeignKey("attendance_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False, default="absent")
    session = db.relationship("AttendanceSession", backref=db.backref("records", cascade="all, delete-orphan"))
    student = db.relationship("User")


class AbsenceJustification(db.Model):
    __tablename__ = "absence_justifications"
    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(db.Integer, db.ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    session_id = db.Column(db.Integer, db.ForeignKey("attendance_sessions.id", ondelete="SET NULL"), nullable=True)
    text = db.Column(db.Text, nullable=True)
    file_path = db.Column(db.String(500), nullable=True)
    status = db.Column(db.String(20), nullable=False, default="pending")
    teacher_comment = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    classroom = db.relationship("Classroom", backref=db.backref("justifications", cascade="all, delete-orphan"))
    student = db.relationship("User")
    session = db.relationship("AttendanceSession")


class AdminServiceRequest(db.Model):
    __tablename__ = "admin_service_requests"
    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    request_type = db.Column(db.String(24), nullable=False, index=True)
    resource = db.Column(db.String(24), nullable=True)
    requested_date = db.Column(db.Date, nullable=True)
    time_slot = db.Column(db.String(80), nullable=True)
    document_type = db.Column(db.String(80), nullable=True)
    message = db.Column(db.Text, nullable=True)
    admin_response = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(20), nullable=False, default="pending")
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    student = db.relationship("User", backref=db.backref("admin_service_requests", cascade="all, delete-orphan"))


class PasswordResetRequest(db.Model):
    __tablename__ = "password_reset_requests"
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False, default="pending", index=True)
    created_at = db.Column(db.DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    handled_at = db.Column(db.DateTime, nullable=True)
    handled_by_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    handled_by = db.relationship("User")


class ScheduleEntry(db.Model):
    __tablename__ = "schedule_entries"
    id = db.Column(db.Integer, primary_key=True)
    classroom_id = db.Column(db.Integer, db.ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    weekday = db.Column(db.Integer, nullable=False)
    start_time = db.Column(db.String(5), nullable=False)
    end_time = db.Column(db.String(5), nullable=False)
    title = db.Column(db.String(160), nullable=False)
    location = db.Column(db.String(160), nullable=True)
    classroom = db.relationship("Classroom", backref=db.backref("schedule_entries", cascade="all, delete-orphan"))
