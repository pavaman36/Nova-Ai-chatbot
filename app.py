import os
import sqlite3
from functools import wraps

from flask import (
    Flask,
    render_template,
    request,
    jsonify,
    session
)

from dotenv import load_dotenv
from werkzeug.security import generate_password_hash, check_password_hash
from google import genai


# Load environment variables
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

app = Flask(__name__)

app.secret_key = os.getenv("SECRET_KEY") or "nova-local-development-key-change-me"

# Gemini configuration
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
gemini_client = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None

MODEL_NAME = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

DATABASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "nova.db")


# -------------------------
# DATABASE
# -------------------------

def get_db():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    conn.commit()
    conn.close()


# Create the users table for both `python app.py` and production WSGI servers.
init_db()


# -------------------------
# AUTHENTICATION DECORATOR
# -------------------------

def login_required(func):

    @wraps(func)
    def wrapper(*args, **kwargs):

        if "user_id" not in session:
            return jsonify({
                "success": False,
                "message": "Please login first."
            }), 401

        return func(*args, **kwargs)

    return wrapper


# -------------------------
# FRONTEND PAGES
# -------------------------

@app.route("/")
def home():
    return render_template("index.html")


@app.route("/auth")
def auth_page():
    return render_template("auth.html")


# -------------------------
# REGISTER API
# -------------------------

@app.route("/api/register", methods=["POST"])
def register():

    data = request.get_json()

    name = data.get("name", "").strip()
    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not name or not email or not password:
        return jsonify({
            "success": False,
            "message": "All fields are required."
        }), 400

    if len(password) < 8:
        return jsonify({
            "success": False,
            "message": "Password must be at least 8 characters."
        }), 400

    hashed_password = generate_password_hash(password)

    conn = get_db()

    try:

        conn.execute("""
            INSERT INTO users (name, email, password)
            VALUES (?, ?, ?)
        """, (name, email, hashed_password))

        conn.commit()

        user = conn.execute("""
            SELECT id, name, email
            FROM users
            WHERE email = ?
        """, (email,)).fetchone()

        session["user_id"] = user["id"]
        session["user_name"] = user["name"]

        return jsonify({
            "success": True,
            "message": "Account created successfully!",
                "user": {
                    "name": user["name"],
                    "email": user["email"]
                }
        }), 201

    except sqlite3.IntegrityError:

        return jsonify({
            "success": False,
            "message": "Email already registered."
        }), 409

    finally:
        conn.close()


# -------------------------
# LOGIN API
# -------------------------

@app.route("/api/login", methods=["POST"])
def login():

    data = request.get_json()

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    conn = get_db()

    user = conn.execute("""
        SELECT *
        FROM users
        WHERE email = ?
    """, (email,)).fetchone()

    conn.close()

    if user is None:
        return jsonify({
            "success": False,
            "message": "Invalid email or password."
        }), 401

    if not check_password_hash(user["password"], password):

        return jsonify({
            "success": False,
            "message": "Invalid email or password."
        }), 401

    session.clear()

    session["user_id"] = user["id"]
    session["user_name"] = user["name"]

    return jsonify({
        "success": True,
        "message": "Login successful!",
        "user": {
            "name": user["name"],
            "email": user["email"]
        }
    })


# -------------------------
# CURRENT USER API
# -------------------------

@app.route("/api/me")
def current_user():

    if "user_id" not in session:

        return jsonify({
            "logged_in": False
        })

    return jsonify({
        "logged_in": True,
        "name": session["user_name"]
    })


# -------------------------
# LOGOUT API
# -------------------------

@app.route("/api/logout", methods=["POST"])
def logout():

    session.clear()

    return jsonify({
        "success": True,
        "message": "Logged out successfully."
    })


# -------------------------
# GEMINI CHATBOT API
# -------------------------

@app.route("/api/chat", methods=["POST"])
def chatbot():

    data = request.get_json()

    message = data.get("message", "").strip()
    history = data.get("history", [])

    if not message:

        return jsonify({
            "success": False,
            "message": "Message cannot be empty."
        }), 400

    if gemini_client is None:
        return jsonify({
            "success": False,
            "message": "Chat is not configured yet. Add GEMINI_API_KEY to your .env file and restart the app."
        }), 503

    # Limit incoming history
    history = history[-12:]

    contents = []

    # Convert frontend history into Gemini format
    for item in history:

        role = item.get("role")
        text = item.get("text", "")

        if role not in ["user", "model"]:
            continue

        if not text:
            continue

        contents.append({
            "role": role,
            "parts": [{"text": text}]
        })

    # Add current user message
    contents.append({
        "role": "user",
        "parts": [{"text": message}]
    })

    try:

        response = gemini_client.models.generate_content(
            model=MODEL_NAME,
            contents=contents
        )

        return jsonify({
            "success": True,
            "reply": response.text
        })

    except Exception as error:

        app.logger.exception("Gemini request failed")

        error_code = getattr(error, "code", None)
        error_type = type(error).__name__
        if error_code in (400, 401, 403):
            message = "Gemini rejected the API key or request. Check the key and API access in Google AI Studio."
        elif error_code == 404:
            message = f"The Gemini model '{MODEL_NAME}' is unavailable for this API key. Check the model name and access."
        elif error_code == 429:
            message = "Gemini's request quota is exhausted. Check your API usage and limits, then try again."
        elif error_code == 503:
            message = "Gemini is temporarily overloaded. Please wait a moment and try again."
        elif error_type in ("ConnectError", "TimeoutException", "ConnectTimeout", "ReadTimeout"):
            message = "Nova could not connect to Gemini. Check your internet connection and try again."
        else:
            message = "Gemini could not complete the request. Check the Flask terminal for the error details, then try again."

        return jsonify({
            "success": False,
            "message": message
        }), 503 if error_code == 503 else 502


# -------------------------
# START SERVER
# -------------------------

if __name__ == "__main__":

    init_db()

    app.run(
        host="0.0.0.0" if os.getenv("PORT") else "127.0.0.1",
        debug=os.getenv("FLASK_DEBUG", "false").lower() == "true",
        port=int(os.getenv("PORT", "5001"))
    )
