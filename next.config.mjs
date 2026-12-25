/** @type {import('next').NextConfig} */
const nextConfig = {
  agentRules: false,
  reactStrictMode: true,
  // Read from disk at request time, so the deployment has to be told to include them.
  outputFileTracingIncludes: { '/api/angles': ['./angles/**/*.json'] },
}

export default nextConfig
