CREATE TABLE IF NOT EXISTS robotics_progress (
    student INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    mission TEXT NOT NULL,
    draft TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    attempts INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student, mission)
);

