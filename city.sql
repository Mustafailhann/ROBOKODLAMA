CREATE TABLE IF NOT EXISTS city_robots (
    student INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    nickname TEXT NOT NULL, paint TEXT NOT NULL, part INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS city_ideas (
    student INTEGER REFERENCES students(id) ON DELETE CASCADE,
    level INTEGER NOT NULL, kind TEXT NOT NULL, tiles TEXT NOT NULL,
    title TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL,
    feedback TEXT NOT NULL DEFAULT '', revision TEXT NOT NULL UNIQUE,
    week TEXT NOT NULL DEFAULT '', PRIMARY KEY(student,level)
);
CREATE TABLE IF NOT EXISTS city_tasks (
    student INTEGER REFERENCES students(id) ON DELETE CASCADE,
    batch TEXT NOT NULL, level INTEGER NOT NULL, prompt TEXT NOT NULL,
    posted INTEGER NOT NULL, finished INTEGER NOT NULL DEFAULT 0,
    team TEXT NOT NULL DEFAULT '', PRIMARY KEY(student,batch)
);
CREATE INDEX IF NOT EXISTS city_task_batch ON city_tasks(batch);
CREATE TABLE IF NOT EXISTS city_members (
    student INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    team TEXT NOT NULL, label TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS city_team ON city_members(team);
