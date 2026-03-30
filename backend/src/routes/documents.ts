import { Router, Request, Response } from 'express';
import multer from 'multer';
import pdf from 'pdf-parse';
import { createEmbedding, getIndex } from '../services/ai';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: '没有上传文件' });
    }

    let text = '';

    if (req.file.mimetype === 'application/pdf') {
      const data = await pdf(req.file.buffer);
      text = data.text;
    } else if (req.file.mimetype === 'text/plain') {
      text = req.file.buffer.toString('utf-8');
    } else {
      return res.status(400).json({ error: '不支持的文件类型' });
    }

    const chunks = splitText(text, 500);
    const index = getIndex();

    const vectors = await Promise.all(
      chunks.map(async (chunk, i) => {
        const embedding = await createEmbedding(chunk);
        return {
          id: `${req.file!.originalname}-${Date.now()}-${i}`,
          values: embedding,
          metadata: {
            text: chunk,
            filename: req.file!.originalname,
            timestamp: new Date().toISOString(),
          },
        };
      })
    );

    await index.upsert(vectors);

    res.json({
      success: true,
      message: '文档上传成功',
      chunks: chunks.length
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: '文档处理失败' });
  }
});

function splitText(text: string, chunkSize: number): string[] {
  const words = text.split(/\s+/);
  const chunks: string[] = [];

  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }

  return chunks;
}

export default router;
