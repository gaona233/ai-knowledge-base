import { Router, Request, Response } from 'express';
import { createEmbedding, generateAnswer, getIndex } from '../services/ai';

const router = Router();

router.post('/', async (req: Request, res: Response) => {
  try {
    const { question } = req.body;

    if (!question) {
      return res.status(400).json({ error: '请提供问题' });
    }

    const queryEmbedding = await createEmbedding(question);
    const index = getIndex();

    const queryResponse = await index.query({
      vector: queryEmbedding,
      topK: 5,
      includeMetadata: true,
    });

    const context = queryResponse.matches
      .map((match) => match.metadata?.text)
      .filter(Boolean)
      .join('\n\n');

    if (!context) {
      return res.json({
        answer: '抱歉，我在知识库中没有找到相关信息。',
        sources: [],
      });
    }

    const answer = await generateAnswer(context, question);

    res.json({
      answer,
      sources: queryResponse.matches.map((match) => ({
        filename: match.metadata?.filename,
        score: match.score,
      })),
    });
  } catch (error) {
    console.error('Query error:', error);
    res.status(500).json({ error: '查询失败' });
  }
});

export default router;
