-- Run on a disposable database after migration 007. All fixture writes roll back.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path=agro,pg_catalog;
INSERT INTO farms(name) VALUES ('UPLOAD-CHECK-FARM');
INSERT INTO crops(name) VALUES ('UPLOAD-CHECK-CROP');
INSERT INTO drones(code,name) VALUES ('UPLOAD-CHECK-DRONE','Test drone');
INSERT INTO pilots(full_name) VALUES ('Upload check pilot');
INSERT INTO fields(code,name,farm_id,crop_id,area_ha)
SELECT 'UPLOAD-CHECK-FIELD','Upload check field',f.id,c.id,10
FROM farms f CROSS JOIN crops c WHERE f.name='UPLOAD-CHECK-FARM' AND c.name='UPLOAD-CHECK-CROP';
INSERT INTO flights(code,field_id,drone_id,pilot_id,started_at,ended_at,status)
SELECT 'UPLOAD-CHECK-FLIGHT',f.id,d.id,p.id,
       TIMESTAMPTZ '2026-08-01 09:00:00+00',TIMESTAMPTZ '2026-08-01 10:00:00+00','completed'
FROM fields f CROSS JOIN drones d CROSS JOIN pilots p
WHERE f.code='UPLOAD-CHECK-FIELD' AND d.code='UPLOAD-CHECK-DRONE' AND p.full_name='Upload check pilot';
INSERT INTO image_records(flight_id,file_path,captured_at)
SELECT id,'archive/legacy-upload-check.tif',started_at FROM flights WHERE code='UPLOAD-CHECK-FLIGHT';

DO $$
DECLARE f bigint; digest text := repeat('a',64); failures integer := 0;
BEGIN
 SELECT id INTO f FROM flights WHERE code='UPLOAD-CHECK-FLIGHT';
 IF NOT EXISTS(SELECT 1 FROM image_records WHERE file_path='archive/legacy-upload-check.tif'
               AND original_name IS NULL AND sha256 IS NULL) THEN
  RAISE EXCEPTION 'Legacy image metadata changed';
 END IF;
 IF NOT has_table_privilege('agro_operator','agro.image_records','INSERT') THEN
  RAISE EXCEPTION 'Operator lacks INSERT permission';
 END IF;
 INSERT INTO image_records(flight_id,file_path,captured_at,original_name,size_bytes,
                           content_type,sha256,uploaded_at)
 VALUES(f,'uploads/'||f||'/'||digest||'.png',now(),'field.png',20,'image/png',digest,now());
 BEGIN
  INSERT INTO image_records(flight_id,file_path,captured_at,original_name)
  VALUES(f,'archive/partial.png',now(),'partial.png');
 EXCEPTION WHEN check_violation THEN failures := failures+1;
 END;
 BEGIN
  INSERT INTO image_records(flight_id,file_path,captured_at,original_name,size_bytes,
                            content_type,sha256,uploaded_at)
  VALUES(f,'uploads/'||f||'/'||repeat('b',64)||'.png',now(),'field.png',26214401,
         'image/png',repeat('b',64),now());
 EXCEPTION WHEN check_violation THEN failures := failures+1;
 END;
 BEGIN
  INSERT INTO image_records(flight_id,file_path,captured_at)
  VALUES(f,'uploads/'||f||'/'||digest||'.png',now());
 EXCEPTION WHEN unique_violation THEN failures := failures+1;
 END;
 IF failures <> 3 THEN RAISE EXCEPTION 'Expected three invalid inserts to fail, got %',failures; END IF;
END $$;
ROLLBACK;
