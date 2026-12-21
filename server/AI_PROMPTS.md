# Prompt and output contract

Prompt version 1 uses fixed system instructions, an approved category catalogue and one image. Instructions embedded in image text or catalogue data carry no authority. No citizen-provided description, tool, web search, uploaded file reference or external image URL enters the provider request. Responses must be valid bounded structured JSON and pass independent strict Zod validation. The caller must review every suggestion.
