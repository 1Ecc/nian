// 让请求直接使用检查过的 DNS 结果。重定向不重试，页面不可读时日批仍可用用户原文。
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isPublicHttpUrl } from '../util.js';

export function publicLookup(host, options, callback) {
  dns.lookup(host, { all: true, family: 4 }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || addresses.some(a => !isPublicHttpUrl('http://' + a.address))) {
      return callback(new Error('地址未解析到公网'));
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

export function fetchDropPage(url) {
  if (!isPublicHttpUrl(url)) throw new Error('只读取公开链接');
  const client = new URL(url).protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(url, { lookup: publicLookup, agent: false, signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'Mozilla/5.0 Nian' } }, res => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.destroy();
        return reject(new Error('无法读取页面'));
      }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) res.destroy(new Error('页面过大'));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
  });
}
