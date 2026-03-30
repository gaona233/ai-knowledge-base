import { Pinecone } from '@pinecone-database/pinecone';
import OpenAI from 'openai';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const pinecone = new Pinecone({
  apiKey: process.env.PINECONE_API_KEY || '',
});

export const getIndex = () => {
  return pinecone.index(process.env.PINECONE_INDEX || 'knowledge-base');
};

export const createEmbedding = async (text: string): Promise<number[]> => {
  const response = await openai.embeddings.create({
    model: 'text-embedding-ada-002',
    input: text,
  });
  return response.data[0].embedding;
};

export const generateAnswer = async (context: string, question: string): Promise<string> => {
  const response = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [
      {
        role: 'system',
        content: '你是一个专业的知识库助手。根据提供的上下文回答用户问题。如果上下文中没有相关信息，请说明无法找到相关内容。',
      },
      {
        role: 'user',
        content: `上下文：\n${context}\n\n问题：${question}`,
      },
    ],
    temperature: 0.7,
  });
  return response.choices[0].message.content || '无法生成回答';
};

export { openai };
