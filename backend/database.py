"""Optional SQLite persistence helper for SecureAI (fixed from prototype v1).

Note: By default, main.py keeps organisational demonstration data in memory and
uses Hindsight for persistent memory storage. Call initialize_database() and
these helpers if you want local SQLite persistence across restarts.
"""

from contextlib import contextmanager
import json
from pathlib import Path
import sqlite3
from typing import Any, Iterator

DATABASE_PATH = Path(__file__).resolve().parent / "security_system.db"


@contextmanager
def get_connection(db_path: str | Path | None = None) -> Iterator[sqlite3.Connection]:
    """Yield a SQLite connection that always commits/rolls back and closes safely."""
    target = str(db_path or DATABASE_PATH)
    connection = sqlite3.connect(target, timeout=10.0)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database(db_path: str | Path | None = None) -> None:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        cursor.execute("PRAGMA journal_mode = WAL")

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_name TEXT NOT NULL,
                content TEXT NOT NULL,
                owner TEXT NOT NULL,
                source_system TEXT NOT NULL,
                source_location TEXT NOT NULL,
                classification TEXT NOT NULL,
                access_permissions TEXT NOT NULL DEFAULT '[]',
                detected_keywords TEXT NOT NULL DEFAULT '[]',
                reason TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS lineage_records (
                document_id INTEGER PRIMARY KEY,
                document_name TEXT NOT NULL,
                source_system TEXT NOT NULL,
                source_location TEXT NOT NULL,
                owner TEXT NOT NULL,
                classification TEXT NOT NULL,
                access_permissions TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            )
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS answer_traces (
                trace_id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id INTEGER NOT NULL,
                document_name TEXT NOT NULL,
                username TEXT NOT NULL,
                decision TEXT NOT NULL,
                answer_preview TEXT NOT NULL,
                was_sanitized INTEGER NOT NULL DEFAULT 0,
                timestamp TEXT NOT NULL,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            )
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS audit_logs (
                log_id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'Unknown',
                activity TEXT NOT NULL,
                document_id INTEGER,
                document_name TEXT,
                result TEXT NOT NULL,
                risk_level TEXT NOT NULL DEFAULT 'None',
                details TEXT NOT NULL DEFAULT '',
                timestamp TEXT NOT NULL,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL
            )
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS approval_requests (
                approval_id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                requester_role TEXT NOT NULL,
                document_id INTEGER NOT NULL,
                document_name TEXT NOT NULL,
                document_classification TEXT NOT NULL,
                request_text TEXT NOT NULL,
                action TEXT NOT NULL,
                request_type TEXT NOT NULL,
                risk_level TEXT NOT NULL,
                intent_level TEXT NOT NULL DEFAULT 'Low',
                approval_status TEXT NOT NULL,
                reviewer TEXT,
                reviewer_role TEXT,
                remarks TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                reviewed_at TEXT,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            )
            """
        )


def _decode_json_list(raw: Any) -> list[str]:
    if isinstance(raw, list):
        return [str(item) for item in raw]
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return [str(item) for item in parsed] if isinstance(parsed, list) else []
    except (TypeError, json.JSONDecodeError):
        return []


def save_document(document: dict[str, Any], db_path: str | Path | None = None) -> int:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        doc_id = document.get("id")
        if doc_id is not None:
            cursor.execute(
                """
                INSERT INTO documents (
                    id, document_name, content, owner, source_system, source_location,
                    classification, access_permissions, detected_keywords, reason, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    document_name = excluded.document_name,
                    content = excluded.content,
                    owner = excluded.owner,
                    source_system = excluded.source_system,
                    source_location = excluded.source_location,
                    classification = excluded.classification,
                    access_permissions = excluded.access_permissions,
                    detected_keywords = excluded.detected_keywords,
                    reason = excluded.reason
                """,
                (
                    doc_id,
                    document["document_name"],
                    document["content"],
                    document.get("owner", "Demo User"),
                    document.get("source_system", "Manual Upload"),
                    document.get("source_location", "User-provided content"),
                    document["classification"],
                    json.dumps(document.get("access_permissions", [])),
                    json.dumps(document.get("detected_keywords", [])),
                    document.get("reason", ""),
                    document.get("created_at", ""),
                ),
            )
            return int(doc_id)

        cursor.execute(
            """
            INSERT INTO documents (
                document_name, content, owner, source_system, source_location,
                classification, access_permissions, detected_keywords, reason, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                document["document_name"],
                document["content"],
                document.get("owner", "Demo User"),
                document.get("source_system", "Manual Upload"),
                document.get("source_location", "User-provided content"),
                document["classification"],
                json.dumps(document.get("access_permissions", [])),
                json.dumps(document.get("detected_keywords", [])),
                document.get("reason", ""),
                document.get("created_at", ""),
            ),
        )
        return int(cursor.lastrowid or 0)


def get_all_documents(db_path: str | Path | None = None) -> list[dict[str, Any]]:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM documents ORDER BY id ASC")
        rows = []
        for row in cursor.fetchall():
            item = dict(row)
            item["detected_keywords"] = _decode_json_list(item.get("detected_keywords"))
            item["access_permissions"] = _decode_json_list(item.get("access_permissions"))
            rows.append(item)
        return rows


def save_lineage_record(record: dict[str, Any], db_path: str | Path | None = None) -> int:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            INSERT INTO lineage_records (
                document_id, document_name, source_system, source_location,
                owner, classification, access_permissions, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(document_id) DO UPDATE SET
                document_name = excluded.document_name,
                source_system = excluded.source_system,
                source_location = excluded.source_location,
                owner = excluded.owner,
                classification = excluded.classification,
                access_permissions = excluded.access_permissions
            """,
            (
                record["document_id"],
                record["document_name"],
                record["source_system"],
                record["source_location"],
                record["owner"],
                record["classification"],
                json.dumps(record.get("access_permissions", [])),
                record["created_at"],
            ),
        )
        return int(record["document_id"])


def save_audit_log(log_entry: dict[str, Any], db_path: str | Path | None = None) -> int:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        cursor.execute(
            """
            INSERT INTO audit_logs (
                username, role, activity, document_id, document_name,
                result, risk_level, details, timestamp
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                log_entry["username"],
                log_entry.get("role", "Unknown"),
                log_entry["activity"],
                log_entry.get("document_id"),
                log_entry.get("document_name"),
                log_entry["result"],
                log_entry.get("risk_level", "None"),
                log_entry.get("details", ""),
                log_entry["timestamp"],
            ),
        )
        return int(cursor.lastrowid or 0)


def get_all_audit_logs(db_path: str | Path | None = None) -> list[dict[str, Any]]:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM audit_logs ORDER BY log_id DESC")
        return [dict(row) for row in cursor.fetchall()]


def save_approval_request(approval: dict[str, Any], db_path: str | Path | None = None) -> int:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        approval_id = approval.get("approval_id")
        if approval_id is not None:
            cursor.execute(
                """
                INSERT INTO approval_requests (
                    approval_id, username, requester_role, document_id, document_name,
                    document_classification, request_text, action, request_type,
                    risk_level, intent_level, approval_status, reviewer, reviewer_role,
                    remarks, created_at, reviewed_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(approval_id) DO UPDATE SET
                    approval_status = excluded.approval_status,
                    reviewer = excluded.reviewer,
                    reviewer_role = excluded.reviewer_role,
                    remarks = excluded.remarks,
                    reviewed_at = excluded.reviewed_at
                """,
                (
                    approval_id,
                    approval["username"],
                    approval.get("requester_role", "Employee"),
                    approval["document_id"],
                    approval.get("document_name", ""),
                    approval.get("document_classification", "Internal"),
                    approval["request_text"],
                    approval["action"],
                    approval.get("request_type", "High-Risk Review"),
                    approval["risk_level"],
                    approval.get("intent_level", "Low"),
                    approval["approval_status"],
                    approval.get("reviewer"),
                    approval.get("reviewer_role"),
                    approval.get("remarks", ""),
                    approval["created_at"],
                    approval.get("reviewed_at"),
                ),
            )
            return int(approval_id)

        cursor.execute(
            """
            INSERT INTO approval_requests (
                username, requester_role, document_id, document_name,
                document_classification, request_text, action, request_type,
                risk_level, intent_level, approval_status, reviewer, reviewer_role,
                remarks, created_at, reviewed_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                approval["username"],
                approval.get("requester_role", "Employee"),
                approval["document_id"],
                approval.get("document_name", ""),
                approval.get("document_classification", "Internal"),
                approval["request_text"],
                approval["action"],
                approval.get("request_type", "High-Risk Review"),
                approval["risk_level"],
                approval.get("intent_level", "Low"),
                approval["approval_status"],
                approval.get("reviewer"),
                approval.get("reviewer_role"),
                approval.get("remarks", ""),
                approval["created_at"],
                approval.get("reviewed_at"),
            ),
        )
        return int(cursor.lastrowid or 0)


def get_all_approval_requests(db_path: str | Path | None = None) -> list[dict[str, Any]]:
    with get_connection(db_path) as connection:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM approval_requests ORDER BY approval_id DESC")
        return [dict(row) for row in cursor.fetchall()]


if __name__ == "__main__":
    initialize_database()
    print(f"Database initialized successfully at {DATABASE_PATH}")
