ALTER TABLE public.consultations
  ADD COLUMN condition_name text,
  ADD COLUMN symptoms text,
  ADD COLUMN risk text;

COMMENT ON COLUMN public.consultations.condition_name IS 'Nhóm bệnh sàng lọc do AI gợi ý, không phải chẩn đoán lâm sàng';
COMMENT ON COLUMN public.consultations.symptoms IS 'Mô tả triệu chứng do người dùng cung cấp khi bắt đầu tư vấn';
COMMENT ON COLUMN public.consultations.risk IS 'Mức ưu tiên sàng lọc: low, medium hoặc high';