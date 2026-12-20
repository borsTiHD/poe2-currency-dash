UPDATE `snapshots` SET `rates` = jsonb(`rates`) WHERE typeof(`rates`) = 'text' AND json_valid(`rates`);--> statement-breakpoint
UPDATE `snapshots` SET `volumes` = jsonb(`volumes`) WHERE typeof(`volumes`) = 'text' AND json_valid(`volumes`);
