export function notFound(req, res, next) {
  return res.status(404).json({ message: `Not found - ${req.originalUrl}` });
}

export function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = statusCode >= 500 ? 'Internal Server Error' : (err.message || 'Request failed');

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = err.message;
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Invalid ID';
  } else if (err.code === 11000) {
    statusCode = 409;
    message = 'A record with these details already exists.';
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Request body contains invalid JSON.';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body is too large.';
  } else if (err.message === 'Not allowed by CORS') {
    statusCode = 403;
    message = 'Origin is not allowed.';
  }

  if (statusCode >= 500) {
    console.error(err);
  }

  return res.status(statusCode).json({ message });
}
