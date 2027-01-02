-- loses data: segments.assessment
-- loses data: segments.conformingprobability
-- loses data: segments.dismissed
-- loses data: segments.endcolumn
-- loses data: segments.endline
-- loses data: segments.notapplicableprobability
-- loses data: segments.startcolumn
-- loses data: segments.startline
-- loses data: segments.violatingprobability
-- loses data: assessments
drop table segments;
drop table assessments;
CREATE TABLE `segments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`path` text NOT NULL,
	`digest` text NOT NULL,
	CONSTRAINT `segments_path_digest_unique` UNIQUE(`path`,`digest`)
);
CREATE TABLE `criteria` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`digest` text NOT NULL,
	CONSTRAINT `criteria_digest_unique` UNIQUE(`digest`)
);
CREATE TABLE `decisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`segment` integer NOT NULL,
	`criteria` integer NOT NULL,
	`model` integer NOT NULL,
	`conformingProbability` real NOT NULL CHECK (`conformingProbability` BETWEEN 0 AND 1),
	`violatingProbability` real NOT NULL CHECK (`violatingProbability` BETWEEN 0 AND 1),
	`notApplicableProbability` real NOT NULL CHECK (`notApplicableProbability` BETWEEN 0 AND 1),
	CONSTRAINT `fk_decisions_segment_segments_id_fk` FOREIGN KEY (`segment`) REFERENCES `segments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_decisions_criteria_criteria_id_fk` FOREIGN KEY (`criteria`) REFERENCES `criteria`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_decisions_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `decisions_segment_criteria_model_unique` UNIQUE(`segment`,`criteria`,`model`)
);
CREATE TABLE `overrides` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`segment` integer NOT NULL,
	`criteria` integer NOT NULL,
	`reason` text,
	CONSTRAINT `fk_overrides_segment_segments_id_fk` FOREIGN KEY (`segment`) REFERENCES `segments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_overrides_criteria_criteria_id_fk` FOREIGN KEY (`criteria`) REFERENCES `criteria`(`id`) ON DELETE CASCADE,
	CONSTRAINT `overrides_segment_criteria_unique` UNIQUE(`segment`,`criteria`)
);
CREATE INDEX `decisions_by_criteria` ON `decisions` (`criteria`);
CREATE INDEX `decisions_by_model` ON `decisions` (`model`);
CREATE INDEX `overrides_by_criteria` ON `overrides` (`criteria`);
