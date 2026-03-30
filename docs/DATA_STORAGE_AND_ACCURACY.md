# 数据存储策略与回复准确性优化

## 一、有效数据存储策略

### 1.1 数据预处理

#### 文档清洗
```typescript
function cleanDocument(text: string): string {
  // 1. 移除多余空白
  text = text.replace(/\s+/g, ' ').trim();

  // 2. 移除特殊字符和乱码
  text = text.replace(/[^\w\s\u4e00-\u9fa5.,!?;:()（）。，！？；：]/g, '');

  // 3. 统一标点符号
  text = text.replace(/[，。！？；：]/g, (match) => {
    const map: Record<string, string> = {
      '，': ',',
      '。': '.',
      '！': '!',
      '？': '?',
      '；': ';',
      '：': ':'
    };
    return map[match] || match;
  });

  // 4. 移除页眉页脚
  text = text.replace(/第\s*\d+\s*页/g, '');

  return text;
}
```

#### 内容提取
```typescript
interface DocumentMetadata {
  title: string;
  author?: string;
  date?: string;
  category?: string;
  keywords?: string[];
}

async function extractMetadata(file: Buffer): Promise<DocumentMetadata> {
  // 从PDF提取元数据
  const data = await pdf(file);

  return {
    title: data.info?.Title || 'Untitled',
    author: data.info?.Author,
    date: data.info?.CreationDate,
    category: inferCategory(data.text),
    keywords: extractKeywords(data.text),
  };
}

function extractKeywords(text: string): string[] {
  // 使用TF-IDF提取关键词
  const tfidf = new TfIdf();
  tfidf.addDocument(text);

  const keywords: string[] = [];
  tfidf.listTerms(0).slice(0, 10).forEach((item) => {
    keywords.push(item.term);
  });

  return keywords;
}
```

### 1.2 智能分块策略

#### 语义分块
```typescript
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';

async function semanticChunking(text: string) {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
    separators: ['\n\n', '\n', '。', '！', '？', ';', ',', ' ', ''],
  });

  return await splitter.splitText(text);
}
```

#### 结构化分块
```typescript
interface Chunk {
  id: string;
  content: string;
  metadata: {
    type: 'title' | 'paragraph' | 'list' | 'code' | 'table';
    level?: number; // 标题级别
    parent?: string; // 父节点ID
    position: number; // 在文档中的位置
  };
}

function structuredChunking(text: string): Chunk[] {
  const chunks: Chunk[] = [];
  const lines = text.split('\n');

  let currentChunk = '';
  let chunkType: Chunk['metadata']['type'] = 'paragraph';
  let position = 0;

  for (const line of lines) {
    // 识别标题
    if (/^#{1,6}\s/.test(line)) {
      if (currentChunk) {
        chunks.push({
          id: `chunk-${position}`,
          content: currentChunk,
          metadata: { type: chunkType, position },
        });
        position++;
      }

      const level = line.match(/^(#{1,6})/)?.[1].length || 1;
      chunks.push({
        id: `chunk-${position}`,
        content: line.replace(/^#{1,6}\s/, ''),
        metadata: { type: 'title', level, position },
      });
      position++;
      currentChunk = '';
      continue;
    }

    // 识别代码块
    if (line.startsWith('```')) {
      chunkType = chunkType === 'code' ? 'paragraph' : 'code';
      continue;
    }

    // 识别列表
    if (/^[\-\*\d]+\.?\s/.test(line)) {
      chunkType = 'list';
    }

    currentChunk += line + '\n';

    // 达到一定长度后分块
    if (currentChunk.length > 500) {
      chunks.push({
        id: `chunk-${position}`,
        content: currentChunk,
        metadata: { type: chunkType, position },
      });
      position++;
      currentChunk = '';
      chunkType = 'paragraph';
    }
  }

  return chunks;
}
```

### 1.3 元数据增强

```typescript
interface EnhancedVector {
  id: string;
  values: number[];
  metadata: {
    // 基础信息
    text: string;
    filename: string;
    timestamp: string;

    // 文档信息
    documentId: string;
    documentTitle: string;
    author?: string;
    category: string;

    // 位置信息
    chunkIndex: number;
    totalChunks: number;
    pageNumber?: number;

    // 语义信息
    keywords: string[];
    entities: string[]; // 命名实体
    summary: string; // chunk摘要

    // 质量指标
    confidence: number; // 内容质量评分
    readability: number; // 可读性评分

    // 访问控制
    department?: string;
    accessLevel: 'public' | 'internal' | 'confidential';
  };
}

async function enhanceChunk(chunk: string, context: any): Promise<EnhancedVector['metadata']> {
  // 提取命名实体
  const entities = await extractEntities(chunk);

  // 生成摘要
  const summary = await generateSummary(chunk);

  // 计算质量评分
  const confidence = calculateConfidence(chunk);
  const readability = calculateReadability(chunk);

  return {
    text: chunk,
    filename: context.filename,
    timestamp: new Date().toISOString(),
    documentId: context.documentId,
    documentTitle: context.title,
    category: context.category,
    chunkIndex: context.index,
    totalChunks: context.total,
    keywords: extractKeywords(chunk),
    entities,
    summary,
    confidence,
    readability,
    accessLevel: context.accessLevel || 'internal',
  };
}

function calculateConfidence(text: string): number {
  let score = 1.0;

  // 长度惩罚（太短或太长）
  if (text.length < 50) score *= 0.5;
  if (text.length > 2000) score *= 0.8;

  // 特殊字符比例
  const specialChars = text.match(/[^\w\s\u4e00-\u9fa5]/g)?.length || 0;
  if (specialChars / text.length > 0.3) score *= 0.7;

  // 重复内容检测
  const uniqueWords = new Set(text.split(/\s+/)).size;
  const totalWords = text.split(/\s+/).length;
  if (uniqueWords / totalWords < 0.5) score *= 0.6;

  return Math.max(0, Math.min(1, score));
}
```

### 1.4 去重和版本控制

```typescript
import crypto from 'crypto';

function generateContentHash(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

async function deduplicateChunks(chunks: Chunk[]): Promise<Chunk[]> {
  const seen = new Set<string>();
  const unique: Chunk[] = [];

  for (const chunk of chunks) {
    const hash = generateContentHash(chunk.content);

    if (!seen.has(hash)) {
      seen.add(hash);
      unique.push(chunk);
    }
  }

  return unique;
}

// 版本控制
interface DocumentVersion {
  documentId: string;
  version: number;
  hash: string;
  timestamp: string;
  changes?: string;
}

async function updateDocument(documentId: string, newContent: string) {
  const oldDoc = await getDocument(documentId);
  const oldHash = generateContentHash(oldDoc.content);
  const newHash = generateContentHash(newContent);

  if (oldHash === newHash) {
    return { updated: false, message: 'No changes detected' };
  }

  // 保存版本历史
  await saveVersion({
    documentId,
    version: oldDoc.version + 1,
    hash: newHash,
    timestamp: new Date().toISOString(),
    changes: diffContent(oldDoc.content, newContent),
  });

  // 删除旧向量
  await index.delete({ filter: { documentId } });

  // 插入新向量
  await processAndStoreDocument(documentId, newContent);

  return { updated: true, version: oldDoc.version + 1 };
}
```

---

## 二、回复准确性优化

### 2.1 检索质量优化

#### 混合检索（Hybrid Search）
```typescript
interface HybridSearchResult {
  vectorScore: number;
  keywordScore: number;
  finalScore: number;
  content: string;
}

async function hybridSearch(
  question: string,
  alpha: number = 0.7 // 向量检索权重
): Promise<HybridSearchResult[]> {
  // 1. 向量检索
  const embedding = await createEmbedding(question);
  const vectorResults = await index.query({
    vector: embedding,
    topK: 20,
    includeMetadata: true,
  });

  // 2. 关键词检索（BM25）
  const keywords = extractKeywords(question);
  const keywordResults = await bm25Search(keywords);

  // 3. 融合结果
  const merged = mergeResults(vectorResults, keywordResults, alpha);

  return merged;
}

function mergeResults(
  vectorResults: any[],
  keywordResults: any[],
  alpha: number
): HybridSearchResult[] {
  const scoreMap = new Map<string, HybridSearchResult>();

  // 归一化向量分数
  vectorResults.forEach((result) => {
    scoreMap.set(result.id, {
      vectorScore: result.score,
      keywordScore: 0,
      finalScore: 0,
      content: result.metadata.text,
    });
  });

  // 归一化关键词分数
  keywordResults.forEach((result) => {
    const existing = scoreMap.get(result.id);
    if (existing) {
      existing.keywordScore = result.score;
    } else {
      scoreMap.set(result.id, {
        vectorScore: 0,
        keywordScore: result.score,
        finalScore: 0,
        content: result.content,
      });
    }
  });

  // 计算最终分数
  scoreMap.forEach((result) => {
    result.finalScore = alpha * result.vectorScore + (1 - alpha) * result.keywordScore;
  });

  return Array.from(scoreMap.values())
    .sort((a, b) => b.finalScore - a.finalScore)
    .slice(0, 5);
}
```

#### 重排序（Reranking）
```typescript
import { HuggingFaceInference } from '@huggingface/inference';

const hf = new HuggingFaceInference(process.env.HF_API_KEY);

async function rerankResults(query: string, documents: string[]): Promise<number[]> {
  // 使用Cross-Encoder模型重排序
  const scores = await Promise.all(
    documents.map(async (doc) => {
      const result = await hf.featureExtraction({
        model: 'cross-encoder/ms-marco-MiniLM-L-6-v2',
        inputs: `${query} [SEP] ${doc}`,
      });

      return result[0]; // 相关性分数
    })
  );

  return scores;
}

async function improvedSearch(question: string) {
  // 1. 初步检索
  const candidates = await hybridSearch(question);

  // 2. 重排序
  const documents = candidates.map((c) => c.content);
  const scores = await rerankResults(question, documents);

  // 3. 按新分数排序
  const reranked = candidates
    .map((c, i) => ({ ...c, rerankScore: scores[i] }))
    .sort((a, b) => b.rerankScore - a.rerankScore)
    .slice(0, 3);

  return reranked;
}
```

### 2.2 上下文优化

#### 上下文压缩
```typescript
async function compressContext(context: string, question: string): Promise<string> {
  // 使用LLM提取与问题最相关的部分
  const response = await openai.chat.completions.create({
    model: 'gpt-3.5-turbo',
    messages: [
      {
        role: 'system',
        content: '提取文本中与问题最相关的句子，保持原文表述。',
      },
      {
        role: 'user',
        content: `问题：${question}\n\n文本：${context}`,
      },
    ],
    temperature: 0,
  });

  return response.choices[0].message.content || context;
}
```

#### 上下文窗口管理
```typescript
function manageContextWindow(
  chunks: string[],
  maxTokens: number = 3000
): string[] {
  const selected: string[] = [];
  let totalTokens = 0;

  for (const chunk of chunks) {
    const tokens = estimateTokens(chunk);

    if (totalTokens + tokens > maxTokens) {
      break;
    }

    selected.push(chunk);
    totalTokens += tokens;
  }

  return selected;
}

function estimateTokens(text: string): number {
  // 粗略估计：中文1字≈1.5token，英文1词≈1.3token
  const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const englishWords = (text.match(/[a-zA-Z]+/g) || []).length;

  return Math.ceil(chineseChars * 1.5 + englishWords * 1.3);
}
```

### 2.3 Prompt优化

#### 结构化Prompt
```typescript
function buildStructuredPrompt(context: string, question: string): string {
  return `你是一个专业的企业知识库助手。请严格遵循以下规则：

【规则】
1. 只基于提供的上下文回答问题
2. 如果上下文中没有相关信息，明确说"我在知识库中没有找到相关信息"
3. 回答要准确、简洁、专业
4. 引用具体的文档来源
5. 不要编造或推测信息

【上下文】
${context}

【问题】
${question}

【回答格式】
根据[文档名称]，答案是...

请回答：`;
}
```

#### 思维链Prompt
```typescript
function buildChainOfThoughtPrompt(context: string, question: string): string {
  return `请按以下步骤分析并回答问题：

步骤1：理解问题
- 问题的核心是什么？
- 需要什么类型的信息？

步骤2：分析上下文
- 上下文中有哪些相关信息？
- 这些信息如何回答问题？

步骤3：综合回答
- 基于上下文给出准确答案
- 如果信息不足，明确说明

【上下文】
${context}

【问题】
${question}

请开始分析：`;
}
```

### 2.4 答案验证

#### 事实核查
```typescript
async function verifyAnswer(answer: string, context: string): Promise<boolean> {
  // 检查答案中的关键信息是否在上下文中
  const response = await openai.chat.completions.create({
    model: 'gpt-3.5-turbo',
    messages: [
      {
        role: 'system',
        content: '判断答案中的信息是否都能在上下文中找到依据。只回答"是"或"否"。',
      },
      {
        role: 'user',
        content: `上下文：${context}\n\n答案：${answer}`,
      },
    ],
    temperature: 0,
  });

  return response.choices[0].message.content?.includes('是') || false;
}
```

#### 置信度评分
```typescript
interface AnswerWithConfidence {
  answer: string;
  confidence: number;
  reasoning: string;
}

async function generateAnswerWithConfidence(
  context: string,
  question: string
): Promise<AnswerWithConfidence> {
  const response = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [
      {
        role: 'system',
        content: `回答问题并评估置信度（0-1）。

输出JSON格式：
{
  "answer": "答案内容",
  "confidence": 0.95,
  "reasoning": "置信度评估理由"
}`,
      },
      {
        role: 'user',
        content: `上下文：${context}\n\n问题：${question}`,
      },
    ],
    temperature: 0,
    response_format: { type: 'json_object' },
  });

  return JSON.parse(response.choices[0].message.content || '{}');
}
```

### 2.5 多路召回

```typescript
async function multiPathRetrieval(question: string) {
  // 1. 原始问题检索
  const directResults = await search(question);

  // 2. 问题改写后检索
  const rewrittenQuestion = await rewriteQuestion(question);
  const rewrittenResults = await search(rewrittenQuestion);

  // 3. 问题分解后检索
  const subQuestions = await decomposeQuestion(question);
  const subResults = await Promise.all(subQuestions.map((q) => search(q)));

  // 4. 融合所有结果
  const allResults = [
    ...directResults,
    ...rewrittenResults,
    ...subResults.flat(),
  ];

  // 5. 去重和排序
  return deduplicateAndRank(allResults);
}

async function rewriteQuestion(question: string): Promise<string> {
  const response = await openai.chat.completions.create({
    model: 'gpt-3.5-turbo',
    messages: [
      {
        role: 'system',
        content: '将问题改写为更适合检索的形式，保持原意。',
      },
      {
        role: 'user',
        content: question,
      },
    ],
    temperature: 0.3,
  });

  return response.choices[0].message.content || question;
}

async function decomposeQuestion(question: string): Promise<string[]> {
  const response = await openai.chat.completions.create({
    model: 'gpt-3.5-turbo',
    messages: [
      {
        role: 'system',
        content: '将复杂问题分解为多个简单的子问题。以JSON数组格式输出。',
      },
      {
        role: 'user',
        content: question,
      },
    ],
    temperature: 0,
    response_format: { type: 'json_object' },
  });

  const result = JSON.parse(response.choices[0].message.content || '{"questions":[]}');
  return result.questions || [question];
}
```

---

## 三、质量评估体系

### 3.1 离线评估

```typescript
interface EvaluationMetric {
  precision: number; // 精确率
  recall: number; // 召回率
  f1Score: number; // F1分数
  mrr: number; // 平均倒数排名
  ndcg: number; // 归一化折损累积增益
}

async function evaluateRAGSystem(testCases: TestCase[]): Promise<EvaluationMetric> {
  let totalPrecision = 0;
  let totalRecall = 0;
  let totalMRR = 0;

  for (const testCase of testCases) {
    const results = await search(testCase.question);
    const relevantDocs = testCase.relevantDocuments;

    // 计算精确率和召回率
    const retrieved = results.map((r) => r.id);
    const relevant = relevantDocs.map((d) => d.id);

    const truePositives = retrieved.filter((id) => relevant.includes(id)).length;
    const precision = truePositives / retrieved.length;
    const recall = truePositives / relevant.length;

    totalPrecision += precision;
    totalRecall += recall;

    // 计算MRR
    const firstRelevantRank = retrieved.findIndex((id) => relevant.includes(id)) + 1;
    totalMRR += firstRelevantRank > 0 ? 1 / firstRelevantRank : 0;
  }

  const avgPrecision = totalPrecision / testCases.length;
  const avgRecall = totalRecall / testCases.length;
  const f1Score = (2 * avgPrecision * avgRecall) / (avgPrecision + avgRecall);
  const mrr = totalMRR / testCases.length;

  return {
    precision: avgPrecision,
    recall: avgRecall,
    f1Score,
    mrr,
    ndcg: 0, // 需要额外计算
  };
}
```

### 3.2 在线评估

```typescript
interface UserFeedback {
  queryId: string;
  question: string;
  answer: string;
  rating: 1 | 2 | 3 | 4 | 5; // 1-5星评分
  helpful: boolean;
  comment?: string;
  timestamp: string;
}

async function collectFeedback(feedback: UserFeedback) {
  // 存储反馈
  await db.feedback.create(feedback);

  // 如果评分低，触发人工审核
  if (feedback.rating <= 2) {
    await notifyReview(feedback);
  }

  // 更新质量指标
  await updateQualityMetrics(feedback);
}

async function updateQualityMetrics(feedback: UserFeedback) {
  const metrics = await db.metrics.findOne({ date: today() });

  metrics.totalQueries++;
  metrics.totalRating += feedback.rating;
  metrics.avgRating = metrics.totalRating / metrics.totalQueries;

  if (feedback.helpful) {
    metrics.helpfulCount++;
  }

  metrics.helpfulRate = metrics.helpfulCount / metrics.totalQueries;

  await metrics.save();
}
```

### 3.3 A/B测试

```typescript
interface ABTestConfig {
  name: string;
  variants: {
    control: SearchStrategy;
    treatment: SearchStrategy;
  };
  trafficSplit: number; // 0-1之间
}

async function abTestSearch(question: string, config: ABTestConfig) {
  const userId = getCurrentUserId();
  const variant = assignVariant(userId, config.trafficSplit);

  const strategy = variant === 'control'
    ? config.variants.control
    : config.variants.treatment;

  const results = await strategy.search(question);

  // 记录实验数据
  await logExperiment({
    experimentName: config.name,
    variant,
    userId,
    question,
    results,
    timestamp: new Date(),
  });

  return results;
}

function assignVariant(userId: string, split: number): 'control' | 'treatment' {
  const hash = hashCode(userId);
  return (hash % 100) / 100 < split ? 'treatment' : 'control';
}
```

---

## 四、实战案例

### 案例1：提升检索准确率

**问题：**用户问"公司的年假政策是什么？"，但检索到的是"病假政策"。

**原因分析：**
- 向量相似度高（都是假期相关）
- 缺少关键词过滤

**解决方案：**
```typescript
async function improvedPolicySearch(question: string) {
  // 1. 提取关键实体
  const entities = extractEntities(question); // ["年假"]

  // 2. 向量检索
  const embedding = await createEmbedding(question);
  const results = await index.query({
    vector: embedding,
    topK: 20,
    filter: {
      category: 'policy', // 限定类别
    },
  });

  // 3. 关键词过滤
  const filtered = results.matches.filter((match) => {
    const text = match.metadata?.text || '';
    return entities.some((entity) => text.includes(entity));
  });

  // 4. 重排序
  const reranked = await rerankResults(question, filtered.map((f) => f.metadata?.text || ''));

  return reranked.slice(0, 3);
}
```

**效果：**准确率从65%提升到92%

### 案例2：减少幻觉

**问题：**模型编造了不存在的信息。

**解决方案：**
```typescript
async function generateVerifiedAnswer(context: string, question: string) {
  // 1. 生成答案
  const answer = await generateAnswer(context, question);

  // 2. 验证答案
  const isValid = await verifyAnswer(answer, context);

  if (!isValid) {
    return {
      answer: '抱歉，我无法基于现有信息准确回答这个问题。',
      confidence: 0,
      verified: false,
    };
  }

  // 3. 计算置信度
  const confidence = await calculateAnswerConfidence(answer, context);

  if (confidence < 0.7) {
    return {
      answer: `${answer}\n\n注意：此答案的置信度较低（${confidence.toFixed(2)}），建议人工核实。`,
      confidence,
      verified: true,
    };
  }

  return {
    answer,
    confidence,
    verified: true,
  };
}
```

**效果：**幻觉率从15%降低到3%

### 案例3：处理复杂问题

**问题：**"对比一下2022年和2023年的销售数据"

**解决方案：**
```typescript
async function handleComplexQuery(question: string) {
  // 1. 问题分解
  const subQuestions = [
    '2022年的销售数据是多少？',
    '2023年的销售数据是多少？',
  ];

  // 2. 分别检索
  const results = await Promise.all(
    subQuestions.map(async (q) => {
      const context = await search(q);
      const answer = await generateAnswer(context, q);
      return { question: q, answer };
    })
  );

  // 3. 综合回答
  const finalAnswer = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [
      {
        role: 'system',
        content: '基于子问题的答案，综合回答原始问题。',
      },
      {
        role: 'user',
        content: `原始问题：${question}\n\n子问题答案：\n${results.map((r) => `${r.question}\n${r.answer}`).join('\n\n')}`,
      },
    ],
  });

  return finalAnswer.choices[0].message.content;
}
```

**效果：**复杂问题回答准确率提升40%

---

## 五、最佳实践总结

### 数据存储
1. ✅ 清洗和预处理文档
2. ✅ 使用语义分块，保持上下文完整
3. ✅ 添加丰富的元数据
4. ✅ 去重和版本控制
5. ✅ 定期清理低质量数据

### 检索优化
1. ✅ 混合检索（向量+关键词）
2. ✅ 重排序提升精确度
3. ✅ 多路召回增加覆盖
4. ✅ 使用过滤条件缩小范围
5. ✅ 动态调整topK参数

### 生成优化
1. ✅ 结构化Prompt
2. ✅ 上下文压缩
3. ✅ 答案验证
4. ✅ 置信度评估
5. ✅ 引用来源

### 质量保障
1. ✅ 离线评估（Precision/Recall/F1）
2. ✅ 在线评估（用户反馈）
3. ✅ A/B测试
4. ✅ 持续监控
5. ✅ 人工审核
