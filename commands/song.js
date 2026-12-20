const axios = require('axios');
const yts = require('yt-search');

const DOWNLOAD_API = 'https://api.eliteprotech.site/download/ytmp3';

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

async function getAudioDownload(youtubeUrl) {
    const response = await tryRequest(() =>
        axios.get(DOWNLOAD_API, {
            ...AXIOS_DEFAULTS,
            params: {
                url: youtubeUrl
            }
        })
    );

    const data = response.data;

    if (!data?.status || !data?.download?.downloadUrl) {
        throw new Error('Audio download URL not found');
    }

    return {
        download: data.download.downloadUrl,
        title: data.download.title || 'song',
        thumbnail: data.download.thumbnail,
        format: data.download.format || 'mp3'
    };
}

async function songCommand(sock, chatId, message) {
    try {
        const text =
            message.message?.conversation ||
            message.message?.extendedTextMessage?.text ||
            '';

        const query = text.trim().split(/\s+/).slice(1).join(' ').trim();

        if (!query) {
            return await sock.sendMessage(chatId, {
                text: 'Usage: .song <song name or YouTube link>'
            }, { quoted: message });
        }

        const isYoutubeUrl = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\/.+/i.test(query);

        let video;

        if (isYoutubeUrl) {
            video = {
                url: query,
                title: 'song',
                thumbnail: null,
                timestamp: 'Unknown'
            };
        } else {
            const search = await yts(query);

            if (!search?.videos?.length) {
                return await sock.sendMessage(chatId, {
                    text: 'No songs found.'
                }, { quoted: message });
            }

            video = search.videos[0];
        }

        const audioData = await getAudioDownload(video.url);

        const title = audioData.title || video.title || 'song';
        const thumbnail = audioData.thumbnail || video.thumbnail;

        if (thumbnail) {
            await sock.sendMessage(chatId, {
                image: { url: thumbnail },
                caption: `🎵 Downloading: *${title}*\n⏱ Duration: ${video.timestamp || 'Unknown'}`
            }, { quoted: message });
        } else {
            await sock.sendMessage(chatId, {
                text: `🎵 Downloading: *${title}*\n⏱ Duration: ${video.timestamp || 'Unknown'}`
            }, { quoted: message });
        }

        const fileName = title
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 100) || 'song';

        await sock.sendMessage(chatId, {
            audio: {
                url: audioData.download
            },
            mimetype: 'audio/mpeg',
            fileName: `${fileName}.mp3`,
            ptt: false
        }, { quoted: message });

    } catch (error) {
        console.error('Song command error:', error.response?.data || error.message);

        await sock.sendMessage(chatId, {
            text: '❌ Failed to download song. Please try again later.'
        }, { quoted: message });
    }
}

module.exports = songCommand;
