-- API operators may remove image metadata only. The image -> observation foreign key
-- remains RESTRICT; the API checks it and never cascades linked evidence.
GRANT DELETE ON agro.image_records TO agro_operator;
