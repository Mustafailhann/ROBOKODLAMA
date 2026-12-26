CREATE TABLE IF NOT EXISTS quiz_questions (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    prompt TEXT NOT NULL,
    options TEXT NOT NULL,
    answer INTEGER NOT NULL CHECK (answer BETWEEN 0 AND 3),
    explanation TEXT NOT NULL DEFAULT '',
    seconds INTEGER NOT NULL DEFAULT 20,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quiz_rooms (
    code TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    questions TEXT NOT NULL,
    phase TEXT NOT NULL DEFAULT 'lobby',
    q_index INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quiz_players (
    room_code TEXT NOT NULL REFERENCES quiz_rooms(code) ON DELETE CASCADE,
    student INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    score INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (room_code, student)
);

CREATE TABLE IF NOT EXISTS quiz_answers (
    room_code TEXT NOT NULL REFERENCES quiz_rooms(code) ON DELETE CASCADE,
    student INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    q_index INTEGER NOT NULL,
    choice INTEGER NOT NULL,
    is_correct INTEGER NOT NULL DEFAULT 0,
    points INTEGER NOT NULL DEFAULT 0,
    answered_at INTEGER NOT NULL,
    PRIMARY KEY (room_code, student, q_index)
);

CREATE TABLE IF NOT EXISTS quiz_stats (
    student INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    games INTEGER NOT NULL DEFAULT 0,
    podiums INTEGER NOT NULL DEFAULT 0,
    best_score INTEGER NOT NULL DEFAULT 0,
    best_pct INTEGER NOT NULL DEFAULT 0,
    total_correct INTEGER NOT NULL DEFAULT 0
);
