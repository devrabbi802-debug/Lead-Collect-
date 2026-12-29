<?php

namespace App\Exceptions;

use Exception;
use Throwable;

class WhatsAppCheckerException extends Exception
{
    public function __construct(string $message = '', public readonly ?int $retryAfter = null, ?Throwable $previous = null)
    {
        parent::__construct($message, 0, $previous);
    }
}
