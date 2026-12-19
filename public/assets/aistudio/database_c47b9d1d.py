import sqlite3
import json
DATABASE_NAME = "security_system.db"


def get_connection():
    connection = sqlite3.connect(DATABASE_NAME)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database():

    connection = get_connection()
    cursor = connection.cursor()

    # Documents table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS documents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            document_name TEXT NOT NULL,
            content TEXT NOT NULL,
            owner TEXT,
            source_system TEXT,
            source_location TEXT,
            classification TEXT NOT NULL,
            detected_keywords TEXT,
            reason TEXT,
            created_at TEXT
        )
    """)

    # Audit logs table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS audit_logs (
            log_id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            activity TEXT,
            document_id INTEGER,
            result TEXT,
            details TEXT,
            timestamp TEXT
        )
    """)

    # Approval requests table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS approval_requests (
            approval_id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            document_id INTEGER,
            request_text TEXT,
            action TEXT,
            risk_level TEXT,
            approval_status TEXT,
            reviewer TEXT,
            remarks TEXT,
            created_at TEXT,
            reviewed_at TEXT
        )
    """)

    connection.commit()
    connection.close()

def save_document(document):

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        INSERT OR REPLACE INTO documents (
            id,
            document_name,
            content,
            owner,
            source_system,
            source_location,
            classification,
            detected_keywords,
            reason,
            created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        document["id"],
        document["document_name"],
        document["content"],
        document.get("owner", "Demo User"),
        document.get("source_system", "Manual Upload"),
        document.get("source_location", "User-provided content"),
        document["classification"],
        json.dumps(document.get("detected_keywords", [])),
        document.get("reason", ""),
        document.get("created_at", "")
    ))

    connection.commit()
    connection.close()

    return "Document saved successfully"

def get_all_documents():

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("SELECT * FROM documents ORDER BY id")

    documents = [dict(row) for row in cursor.fetchall()]

    connection.close()

    return documents
def save_audit_log(log_entry):

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        INSERT INTO audit_logs (
            log_id, username, activity, document_id,
            result, details, timestamp
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        log_entry["log_id"],
        log_entry["username"],
        log_entry["activity"],
        log_entry["document_id"],
        log_entry["result"],
        log_entry["details"],
        log_entry["timestamp"]
    ))

    connection.commit()
    connection.close()

    return "Audit log saved successfully"


def get_all_audit_logs():

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("SELECT * FROM audit_logs ORDER BY log_id")

    logs = [dict(row) for row in cursor.fetchall()]

    connection.close()

    return logs

def save_approval_request(approval):

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        INSERT OR REPLACE INTO approval_requests (
            approval_id, username, document_id,
            request_text, action, risk_level,
            approval_status, reviewer, remarks,
            created_at, reviewed_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        approval["approval_id"],
        approval["username"],
        approval["document_id"],
        approval["request_text"],
        approval["action"],
        approval["risk_level"],
        approval["approval_status"],
        approval.get("reviewer"),
        approval.get("remarks"),
        approval["created_at"],
        approval.get("reviewed_at")
    ))

    connection.commit()
    connection.close()
def get_all_approval_requests():

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute(
        "SELECT * FROM approval_requests ORDER BY approval_id"
    )

    approvals = [dict(row) for row in cursor.fetchall()]

    connection.close()

    return approvals    
if __name__ == "__main__":
    initialize_database()
    print("Database initialized successfully!")