CREATE TABLE `segmentBoundaries` (
	`path` text PRIMARY KEY,
	`digest` text NOT NULL,
	`version` integer NOT NULL,
	`maxTokens` integer NOT NULL,
	`overlapTokens` integer NOT NULL,
	`ranges` text NOT NULL
);
