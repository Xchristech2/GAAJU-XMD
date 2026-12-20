const axios = require('axios');
const yts = require('yt-search');

const DOWNLOAD_API = 'https://api.eliteprotech.site/download/ytmp4';

const AXIOS_DEFAULTS = {
    timeout: 60000,
    headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': 'application/json, text/plain, */*'
    }
};

async function tryRequest(getter, attempts = 3) {
    let lastError;

    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await getter();
        } catch (error) {
            lastError = error;

            if (attempt < attempts) {
                await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
            }
        }
    }

    throw lastError;
}

async function getVideoDownload(youtubeUrl) {
    const response = await tryRequest(() =>
        axios.get(DOWNLOAD_API, {
            ...AXIOS_DEFAULTS,
            params: {
                url: youtubeUrl
            }
        })
    );

    const data = response.data;
    const result = data?.result;

    if (!data?.status || !result?.download_url) {
        throw new Error('EliteProTech API returned no download URL');
    }

    return {
        download: result.download_url,
        title: result.title || 'video',
        thumbnail: result.thumbnail,
        duration: result.duration,
        quality: result.quality || 'Unknown',
        size: result.size || 'Unknown',
        format: result.format || 'mp4'
    };
}

async function videoCommand(sock, chatId, message) {
    try {
        const text =
            message.message?.conversation ||
            message.message?.extendedTextMessage?.text ||
            '';

        const searchQuery = text.trim().split(/\s+/).slice(1).join(' ').trim();

        if (!searchQuery) {
            return await sock.sendMessage(chatId, {
                text: 'What video do you want to download?'
            }, { quoted: message });
        }

        const isYoutubeUrl = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\/.+/i.test(searchQuery);

        let video;

        if (isYoutubeUrl) {
            video = {
                url: searchQuery,
                title: 'Video',
                thumbnail: null
            };
        } else {
            const search = await yts(searchQuery);

            if (!search?.videos?.length) {
                return await sock.sendMessage(chatId, {
                    text: 'No videos found!'
                }, { quoted: message });
            }

            video = search.videos[0];
        }

        const videoData = await getVideoDownload(video.url);

        const title = videoData.title || video.title || 'Video';
        const thumbnail = videoData.thumbnail || video.thumbnail;

        const duration = videoData.duration
            ? `${Math.floor(videoData.duration / 60)}:${String(videoData.duration % 60).padStart(2, '0')}`
            : 'Unknown';

        if (thumbnail) {
            await sock.sendMessage(chatId, {
                image: { url: thumbnail },
                caption: `🎬 *${title}*\n\n⏱ Duration: ${duration}\n🎞 Quality: ${videoData.quality}\n📦 Size: ${videoData.size}\n\n⏳ Downloading video...`
            }, { quoted: message });
        } else {
            await sock.sendMessage(chatId, {
                text: `🎬 *${title}*\n\n⏱ Duration: ${duration}\n🎞 Quality: ${videoData.quality}\n📦 Size: ${videoData.size}\n\n⏳ Downloading video...`
            }, { quoted: message });
        }

        const fileName = title
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 100) || 'video';

        await sock.sendMessage(chatId, {
            video: { url: videoData.download },
            mimetype: 'video/mp4',
            fileName: `${fileName}.mp4`,
            caption: `*${title}*\n\n> *_Downloaded by EliteProTech_*`
        }, { quoted: message });

    } catch (error) {
        console.error('[VIDEO] Command Error:', error.response?.data || error.message);

        let errorMessage = '❌ Failed to download video. Please try again later.';

        if (error.code === 'ECONNABORTED') {
            errorMessage = '❌ Request timed out. Please try again.';
        } else if (error.response?.status === 404) {
            errorMessage = '❌ Video download endpoint or file not found.';
        } else if (error.response?.status >= 500) {
            errorMessage = '❌ Download server is currently unavailable.';
        }

        await sock.sendMessage(chatId, {
            text: errorMessage
        }, { quoted: message });
    }
}

module.exports = videoCommand;
