export const POST_TYPES = [
  "Research Paper",
  "Project Idea",
  "Thesis Help",
  "Collaboration",
  "Question",
  "Dataset",
] as const;

export type PostType = (typeof POST_TYPES)[number];

export const DEFAULT_POST_TYPE: PostType = "Research Paper";
