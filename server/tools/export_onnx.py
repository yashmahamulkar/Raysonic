# One-off: export the YOLOv8 PyTorch weights to ONNX for onnxruntime.
# Needs ultralytics + torch installed only for this step (not at runtime).
# Run from server/:  venv/Scripts/python.exe tools/export_onnx.py [weights.pt]
import sys

from ultralytics import YOLO

weights = sys.argv[1] if len(sys.argv) > 1 else "best8m275.pt"
# Dynamic input size, so frames are padded only to a multiple of 32 exactly like
# ultralytics does for .pt models (a fixed 640x640 square shifts confidences).
# NMS stays in Python (onnx_detector.py).
path = YOLO(weights).export(format="onnx", imgsz=640, opset=17, simplify=True, dynamic=True)
print("exported", path)
